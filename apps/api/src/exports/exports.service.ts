import { HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import ExcelJS from 'exceljs';
import { mediaIds, renderHtml, type ContentDoc } from '@imat/content';
import {
  type RankingSort,
  ErrorCodes,
  optionLabelAt,
  type ExportCreateInput,
  type ExportJobDto,
  type ReportCardDto,
} from '@imat/shared';
import { ENV, Env } from '../config/env';
import { PrismaService } from '../prisma/prisma.service';
import { StorageService } from '../storage/storage.service';
import { MediaService } from '../media/media.service';
import { Queues } from '../queue/queue.module';
import { ResultsService } from '../results/results.service';
import { apiError, AuthContext } from '../common/http';
import { PdfService } from './pdf.service';
import { AuditService } from '../audit/audit.service';
import { SecurityAlertService } from '../security/security-alert.service';

const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const fmt = (n: number | null | undefined) => (n === null || n === undefined ? '–' : n.toFixed(2));

interface FileInfo {
  key: string;
  name: string;
  mime: string;
  bytes: number;
}

/**
 * Text that a candidate controls (names) lands in a spreadsheet that staff open. A cell starting with = + - @ (or a
 * tab / carriage return) is read as a FORMULA by Excel and LibreOffice (data theft, HYPERLINK phishing), so it gets a
 * leading apostrophe. Numbers and dates are not touched.
 */
export function safeCell(v: string): string {
  return /^[=+\-@\t\r]/.test(v) ? `'${v}` : v;
}

type RankingPick = { tagIds?: string[]; sort?: RankingSort };

@Injectable()
export class ExportsService {
  private readonly log = new Logger(ExportsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly media: MediaService,
    private readonly queues: Queues,
    private readonly results: ResultsService,
    private readonly pdf: PdfService,
    private readonly audit: AuditService,
    private readonly alerts: SecurityAlertService,
    @Inject(ENV) private readonly cfg: Env,
  ) {}

  // ───────────── jobs ─────────────

  async create(
    examId: string,
    input: ExportCreateInput,
    auth: AuthContext,
    ip?: string,
  ): Promise<ExportJobDto> {
    const exam = await this.prisma.exam.findFirst({
      where: { id: examId, deletedAt: null },
      select: { id: true },
    });
    if (!exam) throw apiError(HttpStatus.NOT_FOUND, ErrorCodes.NOT_FOUND, 'Exam not found.');
    if (input.attemptId) {
      const a = await this.prisma.attempt.findFirst({
        where: { id: input.attemptId, examId },
        select: { id: true },
      });
      if (!a) throw apiError(HttpStatus.NOT_FOUND, ErrorCodes.NOT_FOUND, 'Attempt not found.');
    }
    const job = await this.prisma.exportJob.create({
      data: {
        kind: input.kind,
        status: 'QUEUED',
        createdById: auth.userId,
        params: {
          examId,
          withAnswers: input.withAnswers,
          attemptId: input.attemptId ?? null,
          tagIds: input.tagIds ?? [],
          sort: input.sort ?? 'score',
        },
      },
    });
    // Exports carry candidate data: who asked for what is recorded.
    await this.audit.log({
      actorId: auth.userId,
      action: 'export.create',
      entity: 'export',
      entityId: job.id,
      diff: {
        kind: input.kind,
        examId,
        withAnswers: input.withAnswers,
        attemptId: input.attemptId ?? null,
      },
      ip,
    });
    // In production the worker service picks it up; in dev/tests there is no worker, so run here.
    if (this.cfg.NODE_ENV !== 'production' && !this.cfg.RUN_WORKER) void this.run(job.id);
    else await this.queues.exports.add('export', { jobId: job.id }, { jobId: job.id });
    return this.toDto(job);
  }

  async get(jobId: string): Promise<ExportJobDto> {
    const job = await this.prisma.exportJob.findUnique({ where: { id: jobId } });
    if (!job) throw apiError(HttpStatus.NOT_FOUND, ErrorCodes.NOT_FOUND, 'Export not found.');
    return this.toDto(job);
  }

  async download(
    jobId: string,
    auth: AuthContext,
    ip?: string,
  ): Promise<{ data: Buffer; name: string; mime: string }> {
    const job = await this.prisma.exportJob.findUnique({ where: { id: jobId } });
    const file = (job?.params as { file?: FileInfo } | null)?.file;
    if (!job || job.status !== 'COMPLETED' || !file)
      throw apiError(HttpStatus.NOT_FOUND, ErrorCodes.NOT_FOUND, 'The file is not ready.');
    const data = await this.storage.get(file.key);
    if (!data) throw apiError(HttpStatus.NOT_FOUND, ErrorCodes.NOT_FOUND, 'The file is gone.');
    await this.audit.log({
      actorId: auth.userId,
      action: 'export.download',
      entity: 'export',
      entityId: jobId,
      ip,
    });
    await this.alerts.raise(
      'export_download',
      { file: file.name, by: auth.username },
      { actorId: auth.userId, ip, subject: jobId },
    );
    return { data, name: file.name, mime: file.mime };
  }

  private toDto(job: {
    id: string;
    kind: string;
    status: string;
    createdAt: Date;
    params: unknown;
  }): ExportJobDto {
    const p = (job.params ?? {}) as { file?: FileInfo; error?: string };
    return {
      id: job.id,
      kind: job.kind as ExportJobDto['kind'],
      status: (['QUEUED', 'RUNNING', 'COMPLETED', 'FAILED'].includes(job.status)
        ? job.status
        : 'QUEUED') as ExportJobDto['status'],
      fileName: p.file?.name ?? null,
      bytes: p.file?.bytes ?? null,
      error: p.error ?? null,
      createdAt: job.createdAt.toISOString(),
    };
  }

  /** Worker entry point. Never throws: failures are stored on the job. */
  async run(jobId: string): Promise<void> {
    const job = await this.prisma.exportJob.findUnique({ where: { id: jobId } });
    if (!job || job.status === 'COMPLETED') return;
    const params = job.params as {
      examId: string;
      withAnswers: boolean;
      attemptId: string | null;
      tagIds?: string[];
      sort?: RankingSort;
    };
    await this.prisma.exportJob.update({ where: { id: jobId }, data: { status: 'RUNNING' } });
    try {
      let file: { data: Buffer; name: string; mime: string };
      if (job.kind === 'RESULTS_XLSX') file = await this.resultsXlsx(params.examId, params);
      else if (job.kind === 'RANKING_PDF') file = await this.rankingPdf(params.examId, params);
      else if (job.kind === 'QUESTIONS_PDF')
        file = await this.questionsPdf(params.examId, params.withAnswers);
      else if (job.kind === 'EXAM_JSON') file = await this.examJson(params.examId);
      else file = await this.reportCardsPdf(params.examId, params.attemptId);
      const key = `exports/${jobId}/${file.name}`;
      await this.storage.put(key, file.data);
      await this.prisma.exportJob.update({
        where: { id: jobId },
        data: {
          status: 'COMPLETED',
          params: {
            ...params,
            file: { key, name: file.name, mime: file.mime, bytes: file.data.length },
          },
        },
      });
    } catch (e) {
      this.log.error(`Export ${jobId} failed: ${String(e)}`);
      await this.prisma.exportJob.update({
        where: { id: jobId },
        data: {
          status: 'FAILED',
          params: { ...params, error: 'The export could not be created.' },
        },
      });
    }
  }

  // ───────────── Excel ─────────────

  /** Every result row of an exam in the order and with the tag filter chosen on screen. */
  private async allRows(examId: string, pick: RankingPick) {
    const tagIds = pick.tagIds?.length ? pick.tagIds : undefined;
    const page = (p: number) =>
      this.results.adminResults(examId, {
        page: p,
        pageSize: 200,
        tagIds,
        sort: pick.sort ?? 'score',
      });
    const first = await page(1);
    const rows = [...first.items];
    for (let p = 2; rows.length < first.total; p++) rows.push(...(await page(p)).items);
    const tagNames = tagIds
      ? (
          await this.prisma.tag.findMany({
            where: { id: { in: tagIds } },
            orderBy: { name: 'asc' },
            select: { name: true },
          })
        ).map((x) => x.name)
      : [];
    // ranking-<exam>-<tag|all>-<date>
    const stem = `ranking-${slug(first.exam.title)}-${tagNames.length ? slug(tagNames.join('-')) : 'all'}-${new Date().toISOString().slice(0, 10)}`;
    return { first, rows, tagNames, stem, filtered: !!tagIds };
  }

  private async rankingPdf(examId: string, pick: RankingPick) {
    const { first, rows, tagNames, stem, filtered } = await this.allRows(examId, pick);
    const ranked = rows.filter((r) => r.score !== null);
    const secs = first.exam.sections;
    const cell = (v: unknown) => `<td>${esc(String(v ?? '–'))}</td>`;
    const head = [
      ...(filtered ? ['#'] : []),
      'Rank',
      'Name',
      'Tags',
      ...secs.map((s) => `${s.title} %`),
      'Total %',
      'Score',
      'IMAT score',
      'Tarāz',
    ];
    const body = `<h1>${esc(first.exam.title)}: ranking</h1>
<p class="meta">${tagNames.length ? `Tags: ${esc(tagNames.join(', '))} · ` : ''}${ranked.length} candidates</p>
<table class="ranking"><thead><tr>${head.map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>
${ranked
  .map(
    (r) =>
      `<tr>${filtered ? cell(r.groupRank) : ''}${cell(r.rank)}${cell(`${r.firstName} ${r.lastName}`)}${cell(r.tags.map((x) => x.name).join(', '))}${secs.map((s) => cell(r.subjectPercents[s.id])).join('')}${cell(r.percent)}${cell(r.score)}${cell(r.imatScore)}${cell(r.standing)}</tr>`,
  )
  .join('')}
</tbody></table>
<style>.ranking{width:100%;border-collapse:collapse;font-size:9px}.ranking th,.ranking td{border:1px solid #d1d5db;padding:3px 4px;text-align:left}.ranking th{background:#f3f4f6}.meta{color:#4b5563}</style>`;
    const { pdf } = await this.pdf.render(`${first.exam.title} ranking`, body);
    return { data: pdf, name: `${stem}.pdf`, mime: 'application/pdf' };
  }

  private async resultsXlsx(examId: string, pick: RankingPick) {
    const { first, rows, tagNames, stem, filtered } = await this.allRows(examId, pick);
    const wb = new ExcelJS.Workbook();
    wb.creator = 'Exam Abad';
    const ws = wb.addWorksheet('Results');
    const secs = first.exam.sections;
    ws.columns = [
      { header: 'Rank', key: 'rank', width: 7 },
      ...(filtered ? [{ header: 'Rank in filter', key: 'groupRank', width: 14 }] : []),
      { header: 'Username', key: 'username', width: 18 },
      { header: 'First name', key: 'first', width: 16 },
      { header: 'Last name', key: 'last', width: 18 },
      { header: 'Tags', key: 'tags', width: 24 },
      { header: 'University', key: 'university', width: 24 },
      { header: 'Region', key: 'region', width: 8 },
      { header: 'Submitted (UTC)', key: 'submitted', width: 20 },
      { header: 'How it ended', key: 'reason', width: 14 },
      { header: 'Score', key: 'score', width: 9 },
      { header: 'IMAT score', key: 'imat', width: 11 },
      { header: 'Total %', key: 'percent', width: 9 },
      { header: 'Tarāz', key: 'standing', width: 8 },
      { header: 'Correct', key: 'correct', width: 9 },
      { header: 'Wrong', key: 'wrong', width: 8 },
      { header: 'Blank', key: 'blank', width: 8 },
      ...secs.flatMap((s, i) => [
        { header: `${s.title} score`, key: `ss${i}`, width: 14 },
        { header: `${s.title} %`, key: `sp${i}`, width: 12 },
        { header: `${s.title} correct`, key: `sc${i}`, width: 14 },
      ]),
    ];
    for (const r of rows) {
      const byId = new Map(r.sections.map((s) => [s.sectionId, s]));
      ws.addRow({
        rank: r.rank,
        groupRank: r.groupRank,
        tags: safeCell(r.tags.map((x) => x.name).join(', ')),
        percent: r.percent,
        standing: r.standing,
        university: safeCell(r.university ?? ''),
        imat: r.imatScore,
        username: safeCell(r.username),
        first: safeCell(r.firstName),
        last: safeCell(r.lastName),
        region: r.homeRegion,
        submitted: r.submittedAt ? r.submittedAt.replace('T', ' ').slice(0, 19) : '',
        reason: r.submitReason ?? 'In progress',
        score: r.score,
        correct: r.correct,
        wrong: r.wrong,
        blank: r.blank,
        ...Object.fromEntries(
          secs.flatMap((s, i) => [
            [`ss${i}`, byId.get(s.id)?.score ?? null],
            [`sp${i}`, r.subjectPercents[s.id] ?? null],
            [`sc${i}`, byId.get(s.id)?.correct ?? null],
          ]),
        ),
      });
    }
    const head = ws.getRow(1);
    head.font = { bold: true };
    head.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE5E7EB' } };
    ws.views = [{ state: 'frozen', ySplit: 1 }];
    ws.getColumn('score').numFmt = '0.00';
    const sum = wb.addWorksheet('Summary');
    sum.addRows([
      ['Exam', safeCell(first.exam.title)],
      ...(tagNames.length ? [['Tag filter', safeCell(tagNames.join(', '))]] : []),
      ['Started', first.stats.started],
      ['Submitted', first.stats.submitted],
      ['Average score', first.stats.average],
      ['Highest score', first.stats.highest],
      ['Lowest score', first.stats.lowest],
    ]);
    sum.getColumn(1).font = { bold: true };
    sum.getColumn(1).width = 18;
    sum.getColumn(2).width = 40;
    const data = Buffer.from(await wb.xlsx.writeBuffer());
    return {
      data,
      name: `${stem}.xlsx`,
      mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    };
  }

  // ───────────── PDF ─────────────

  private async mediaDataUrl(id: string): Promise<string> {
    const m = await this.media.read(id);
    return `data:${m.mime};base64,${m.data.toString('base64')}`;
  }

  /** Replaces every image URL placeholder in rendered HTML with an inline data URI. */
  private async inlineImages(html: string): Promise<string> {
    const ids = [...new Set([...html.matchAll(/media-ref:([0-9a-f-]{36})/g)].map((m) => m[1]!))];
    let out = html;
    for (const id of ids)
      out = out.split(`media-ref:${id}`).join(await this.mediaDataUrl(id).catch(() => ''));
    return out;
  }

  private doc(d: unknown): string {
    return renderHtml(d as ContentDoc, { mediaUrl: (id) => `media-ref:${id}` });
  }

  /**
   * The whole exam as one JSON file: settings, sections, every question (stem, options, correct answer,
   * explanation, topic) and the images it uses (base64), so it can be archived, reviewed or re-imported elsewhere.
   * Candidate data is NOT included.
   */
  private async examJson(examId: string) {
    const exam = await this.prisma.exam.findUniqueOrThrow({
      where: { id: examId },
      include: {
        sections: {
          orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
          include: {
            questions: {
              orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
              include: {
                questionVersion: {
                  select: {
                    stem: true,
                    options: true,
                    correctOptionId: true,
                    explanation: true,
                    questionId: true,
                  },
                },
              },
            },
          },
        },
      },
    });
    const mediaIdSet = new Set<string>();
    let n = 0;
    const sections = exam.sections.map((s) => ({
      title: s.title,
      sortOrder: s.sortOrder,
      questions: s.questions.map((q) => {
        const v = q.questionVersion;
        const options = (v.options as { id: string; body: unknown }[]).map((o, i) => {
          mediaIds(o.body as ContentDoc).forEach((m) => mediaIdSet.add(m));
          return { label: optionLabelAt(i), id: o.id, body: o.body };
        });
        mediaIds(v.stem as unknown as ContentDoc).forEach((m) => mediaIdSet.add(m));
        mediaIds(v.explanation as unknown as ContentDoc).forEach((m) => mediaIdSet.add(m));
        const correct = (v.options as { id: string }[]).findIndex(
          (o) => o.id === v.correctOptionId,
        );
        n += 1;
        return {
          number: n,
          questionId: v.questionId,
          stem: v.stem,
          options,
          correctLabel: correct >= 0 ? optionLabelAt(correct) : null,
          explanation: v.explanation,
        };
      }),
    }));
    const media: Record<string, { mime: string; base64: string }> = {};
    for (const id of mediaIdSet) {
      const m = await this.media.read(id).catch(() => null);
      if (m) media[id] = { mime: m.mime, base64: m.data.toString('base64') };
    }
    const {
      createdById: _createdById,
      deletedAt: _deletedAt,
      sections: _sections,
      ...settings
    } = exam as typeof exam & { createdById: string };
    void _createdById;
    void _deletedAt;
    void _sections;
    const out = {
      format: 'exam-abad-exam/1',
      exportedAt: new Date().toISOString(),
      exam: settings,
      questionCount: n,
      sections,
      media,
    };
    return {
      data: Buffer.from(JSON.stringify(out, null, 2), 'utf8'),
      name: `exam-${slug(exam.title)}.json`,
      mime: 'application/json',
    };
  }

  private async questionsPdf(examId: string, withAnswers: boolean) {
    const exam = await this.prisma.exam.findUniqueOrThrow({
      where: { id: examId },
      select: {
        title: true,
        durationMinutes: true,
        sections: {
          orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
          select: {
            title: true,
            questions: {
              orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
              select: {
                questionVersion: {
                  select: { stem: true, options: true, correctOptionId: true, explanation: true },
                },
              },
            },
          },
        },
      },
    });
    let n = 0;
    const parts: string[] = [
      `<h1>${esc(exam.title)}</h1><p class="muted">${withAnswers ? 'With answer key' : 'Questions'} · ${exam.durationMinutes} minutes</p>`,
    ];
    for (const s of exam.sections) {
      parts.push(`<h2>${esc(s.title)}</h2>`);
      for (const q of s.questions) {
        const v = q.questionVersion;
        n += 1;
        const opts = (v.options as { id: string; body: unknown }[])
          .map(
            (o, i) =>
              `<li class="${withAnswers && o.id === v.correctOptionId ? 'ok' : ''}"><span class="lab">${optionLabelAt(i)}.</span><div>${this.doc(o.body)}</div></li>`,
          )
          .join('');
        const expl =
          withAnswers && v.explanation
            ? `<div class="expl"><b>Explanation.</b> ${this.doc(v.explanation)}</div>`
            : '';
        parts.push(
          `<div class="q"><div><span class="num">${n}.</span> ${this.doc(v.stem)}</div><ul class="opts">${opts}</ul>${expl}</div>`,
        );
      }
    }
    const { pdf } = await this.pdf.render(exam.title, await this.inlineImages(parts.join('')));
    return {
      data: pdf,
      name: `${withAnswers ? 'answer-key' : 'questions'}-${slug(exam.title)}.pdf`,
      mime: 'application/pdf',
    };
  }

  private cardHtml(name: string, username: string, c: ReportCardDto): string {
    const secRows = c.sections
      .map(
        (s) =>
          `<tr><td>${esc(s.title)}</td><td class="n">${s.correct}</td><td class="n">${s.wrong}</td><td class="n">${s.blank}</td><td class="n">${fmt(s.score)}</td><td class="n">${s.percent.toFixed(1)}%</td><td><div class="bar"><i style="width:${Math.min(100, s.percent)}%"></i></div></td><td class="n">${s.averagePercent === null ? '–' : s.averagePercent.toFixed(1) + '%'}</td></tr>`,
      )
      .join('');
    return `<section class="card"><h1>Report card</h1><p class="muted">${esc(c.title)}</p>
<p><b>${esc(name)}</b> <span class="muted">(${esc(username)})</span></p>
<div class="score">${fmt(c.totalScore)} <span class="muted">/ ${fmt(c.maxScore)}</span></div>
<div class="kpis"><div class="kpi"><b>${c.correct}</b>correct</div><div class="kpi"><b>${c.wrong}</b>wrong</div><div class="kpi"><b>${c.blank}</b>blank</div>
<div class="kpi"><b>${c.rank ? `${c.rank.rank} / ${c.rank.participants}` : '–'}</b>rank</div><div class="kpi"><b>${fmt(c.average)}</b>average score</div><div class="kpi"><b>${fmt(c.imatScore)}</b>IMAT score</div><div class="kpi"><b>${fmt(c.extremes.highestScore)} / ${fmt(c.extremes.lowestScore)}</b>highest / lowest</div></div>
<table><thead><tr><th>Section</th><th class="n">Correct</th><th class="n">Wrong</th><th class="n">Blank</th><th class="n">Score</th><th class="n">%</th><th>Performance</th><th class="n">Avg %</th></tr></thead><tbody>${secRows}</tbody></table>
<p class="muted">Scoring: +${c.scoring.correct} correct, ${c.scoring.wrong} wrong, ${c.scoring.blank} blank.</p></section>`;
  }

  private async reportCardsPdf(examId: string, attemptId: string | null) {
    const keys = await this.results.examKeys(examId);
    const where = attemptId ? { id: attemptId, examId } : { examId, submittedAt: { not: null } };
    const attempts = await this.prisma.attempt.findMany({
      where,
      orderBy: { score: 'desc' },
      select: { id: true, user: { select: { firstName: true, lastName: true, username: true } } },
    });
    const cards: string[] = [];
    for (const a of attempts) {
      const c = await this.results.adminReportCard(a.id);
      if (c)
        cards.push(this.cardHtml(`${a.user.firstName} ${a.user.lastName}`, a.user.username, c));
    }
    if (!cards.length) throw new Error('No submitted attempts to print.');
    const { pdf } = await this.pdf.render(keys.title, cards.join(''));
    return { data: pdf, name: `report-cards-${slug(keys.title)}.pdf`, mime: 'application/pdf' };
  }
}

const slug = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 40) || 'exam';

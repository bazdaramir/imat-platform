// One-off converter: the printed exam pages exported from the old platform (HTML "printform" files and two PDFs)
// -> clean JSON that `apps/api/src/import-exams.ts` loads into the question bank and the exam list.
//
//   node tools/parse-eazm.mjs "<folder with the printform*.html and the two eazm PDFs>"
//
// The sources contain NO answer key, so every question is stored without one (see import-exams.ts).
// Dev-time only: needs jsdom (already in the workspace through vitest) and `pdftotext` (poppler) for the PDFs.
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const require = createRequire(import.meta.url);
const root = resolve(new URL('..', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'));
const store = join(root, 'node_modules', '.pnpm');
const jsdomDir = readdirSync(store).find((d) => d.startsWith('jsdom@'));
const { JSDOM } = require(join(store, jsdomDir, 'node_modules', 'jsdom'));
const content = await import(new URL('../packages/content/dist/index.js', import.meta.url).href);

const SRC = process.argv[2];
if (!SRC) throw new Error('Pass the folder with the exported files.');
const OUT = join(root, 'apps', 'api', 'data', 'exams');
mkdirSync(OUT, { recursive: true });

const PERSIAN = '۰۱۲۳۴۵۶۷۸۹';
const latinDigits = (s) => s.replace(/[۰-۹]/g, (d) => String(PERSIAN.indexOf(d)));
const report = [];

// ───────────── HTML -> content doc ─────────────
function cleanLatex(raw) {
  let l = latinDigits(raw)
    .replace(/^\s*\\\(/, '')
    .replace(/\\\)\s*$/, '')
    .trim();
  return l.replace(/&amp;/g, '&');
}

/** Inline nodes of a DOM node. `figs` collects the names of images that are not available. */
function inlines(node, marks, figs) {
  const out = [];
  for (const c of node.childNodes) {
    if (c.nodeType === 3) {
      const text = latinDigits(
        c.textContent.replace(/[\u00a0\u200b-\u200f]/g, ' ').replace(/\s+/g, ' '),
      );
      if (text)
        out.push({
          type: 'text',
          text,
          ...(marks.length ? { marks: marks.map((type) => ({ type })) } : {}),
        });
    } else if (c.nodeType === 1) {
      const tag = c.tagName.toLowerCase();
      if (tag === 'br') out.push({ type: 'hardBreak' });
      else if (tag === 'img') {
        const name = (c.getAttribute('src') ?? '').split('/').pop();
        figs.push(name);
        out.push({
          type: 'text',
          text: `[Figure missing: upload the image "${name}"]`,
          marks: [{ type: 'italic' }],
        });
      } else if (c.classList.contains('math-tex')) {
        const latex = cleanLatex(c.textContent);
        if (latex) out.push({ type: 'mathInline', attrs: { latex } });
      } else {
        const m = [...marks];
        if (tag === 'strong' || tag === 'b') m.push('bold');
        if (tag === 'em' || tag === 'i' || tag === 'cite') m.push('italic');
        if (tag === 'sub') m.push('subscript');
        if (tag === 'sup') m.push('superscript');
        out.push(...inlines(c, [...new Set(m)], figs));
      }
    }
  }
  return out;
}

function trimInlines(arr) {
  const a = [...arr];
  while (a.length && (a[0].type === 'hardBreak' || (a[0].type === 'text' && !a[0].text.trim())))
    a.shift();
  while (
    a.length &&
    (a.at(-1).type === 'hardBreak' || (a.at(-1).type === 'text' && !a.at(-1).text.trim()))
  )
    a.pop();
  if (a[0]?.type === 'text') a[0] = { ...a[0], text: a[0].text.replace(/^\s+/, '') };
  if (a.at(-1)?.type === 'text')
    a[a.length - 1] = { ...a.at(-1), text: a.at(-1).text.replace(/\s+$/, '') };
  return a;
}

/** Right-to-left typing left a leading ":" or "?" in front of some sentences: move it to the end. */
function fixLeadingMark(arr) {
  const first = arr[0];
  if (first?.type === 'text' && /^[:?]\s*\S/.test(first.text)) {
    const mark = first.text[0];
    arr[0] = { ...first, text: first.text.slice(1).trimStart() };
    const last = arr.at(-1);
    if (last?.type === 'text')
      arr[arr.length - 1] = { ...last, text: last.text.replace(/\s+$/, '') + mark };
    else arr.push({ type: 'text', text: mark });
  }
  return arr;
}

/** Two or more line breaks in a row start a new paragraph. */
function splitParagraphs(arr) {
  const paras = [[]];
  let breaks = 0;
  for (const n of arr) {
    if (n.type === 'hardBreak') {
      breaks += 1;
      continue;
    }
    if (breaks >= 2) paras.push([]);
    else if (breaks === 1) paras.at(-1).push({ type: 'hardBreak' });
    breaks = 0;
    paras.at(-1).push(n);
  }
  return paras;
}

function blocksFromInlines(arr) {
  return splitParagraphs(trimInlines(arr))
    .map((p) => fixLeadingMark(trimInlines(p)))
    .filter((p) => p.length)
    .map((p) => ({ type: 'paragraph', content: p }));
}

function docFromNodes(nodes, figs) {
  const blocks = [];
  let loose = [];
  const flush = () => {
    if (loose.length) blocks.push(...blocksFromInlines(loose));
    loose = [];
  };
  for (const c of nodes) {
    if (c.nodeType === 1 && c.tagName.toLowerCase() === 'p') {
      flush();
      blocks.push(...blocksFromInlines(inlines(c, [], figs)));
    } else if (c.nodeType === 1 && c.classList?.contains('qnum')) continue;
    else if (c.nodeType === 1 && c.tagName.toLowerCase() === 'div') continue;
    else loose.push(...inlines({ childNodes: [c] }, [], figs));
  }
  flush();
  return { type: 'doc', content: blocks.length ? blocks : [{ type: 'paragraph' }] };
}

function optionDoc(label, idx, lettered, figs) {
  const holder = { childNodes: [...label.childNodes] };
  let arr = trimInlines(inlines(holder, [], figs));
  // leading "1 - " (position) and, when the exam letters its options, "A)" / "A." / "A "
  if (arr[0]?.type === 'text')
    arr[0] = { ...arr[0], text: arr[0].text.replace(/^\s*\d+\s*-\s*/, '') };
  const letter = 'ABCDE'[idx];
  if (lettered) {
    if (arr[0]?.type === 'text') {
      const re = new RegExp(`^\\s*${letter}\\s*[\\.\\)]\\s*`);
      const bare = new RegExp(`^\\s*${letter}\\s+(?=\\S)`);
      if (re.test(arr[0].text)) arr[0] = { ...arr[0], text: arr[0].text.replace(re, '') };
      else if (bare.test(arr[0].text) && arr[0].text.trim().length > 2)
        arr[0] = { ...arr[0], text: arr[0].text.replace(bare, '') };
    } else if (arr[0]?.type === 'mathInline') {
      const re = new RegExp(`^\\s*${letter}\\s*[\\.\\)]\\s*`);
      if (re.test(arr[0].attrs.latex))
        arr[0] = { ...arr[0], attrs: { latex: arr[0].attrs.latex.replace(re, '') } };
    }
  }
  arr = trimInlines(arr.filter((n) => !(n.type === 'text' && n.text === '')));
  return {
    type: 'doc',
    content: [{ type: 'paragraph', content: arr.length ? arr : [{ type: 'text', text: letter }] }],
  };
}

function parseHtml(file) {
  const html = readFileSync(file, 'utf8');
  const dom = new JSDOM(html);
  const doc = dom.window.document;
  const boxes = [...doc.querySelectorAll('.qbox')];
  const raw = boxes.map((box) => {
    const stemEl = box.querySelector('.col-md-12');
    const labels = [...box.querySelectorAll('.col-sm-6 label')];
    return { stemEl, labels };
  });
  const lettered =
    raw.flatMap((r) => r.labels).filter((l) => /^\s*\d+\s*-\s*[A-E]\s*[.)]/.test(l.textContent))
      .length /
      raw.flatMap((r) => r.labels).length >
    0.5;
  const questions = raw.map((r, i) => {
    const figs = [];
    const stem = docFromNodes([...r.stemEl.childNodes], figs);
    const options = r.labels.map((l, k) => optionDoc(l, k, lettered, figs));
    return { n: i + 1, stem, options, missingFigures: figs };
  });
  return { questions, lettered };
}

// ───────────── PDF -> content doc (text only: formulas and pictures are not in the text layer) ─────────────
function parsePdf(file) {
  const text = execFileSync('pdftotext', ['-layout', file, '-'], {
    maxBuffer: 64 * 1024 * 1024,
  }).toString('utf8');
  const lines = text
    .split(/\r?\n/)
    .filter(
      (l) =>
        !/^\d+\/\d+\/\d+, \d+:\d+ [AP]M\s+eazm\.ir/.test(l.trim()) &&
        !/^https:\/\/eazm\.ir\/admin\/printform/.test(l.trim()),
    );
  const questions = [];
  let cur = null;
  let target = null; // 'stem' | option index
  for (const raw of lines) {
    const line = raw.replace(/\s+$/, '');
    if (!line.trim()) {
      if (cur && target === 'stem') cur.stemBreak = true;
      continue;
    }
    const opt = /^\s*([A-E])\.\s+(.*?)\s+-\s?(\d)\s*$/.exec(line);
    const qs = /^(.*\S)\s{3,}-\s?(\d+)\s*$/.exec(line) ?? /^(.*\S)\s+-\s?(\d+)\s*$/.exec(line);
    if (opt && cur) {
      cur.options[Number(opt[3]) - 1] = [opt[2]];
      target = Number(opt[3]) - 1;
    } else if (qs && !/^\s*[A-E]\.\s/.test(line)) {
      cur = { n: Number(qs[2]), stem: [[qs[1].trim()]], options: [], stemBreak: false };
      questions.push(cur);
      target = 'stem';
    } else if (cur) {
      if (target === 'stem') {
        if (cur.stemBreak) cur.stem.push([]);
        cur.stemBreak = false;
        cur.stem.at(-1).push(line.trim());
      } else if (target !== null) cur.options[target].push(line.trim());
    }
  }
  const para = (ls) => ({
    type: 'paragraph',
    content: [{ type: 'text', text: latinDigits(ls.join(' ').replace(/\s+/g, ' ').trim()) }],
  });
  return {
    lettered: true,
    questions: questions
      .filter((q) => q.options.filter(Boolean).length >= 3)
      .map((q) => ({
        n: q.n,
        stem: { type: 'doc', content: q.stem.filter((p) => p.length).map(para) },
        options: q.options.filter(Boolean).map((o) => ({ type: 'doc', content: [para(o)] })),
        missingFigures: [],
      })),
  };
}

// ───────────── run ─────────────
const FILES = [
  { file: 'printform.html', physicsFirst: true },
  { file: 'printform 2.html' },
  { file: 'printform 3.html' },
  { file: 'printform 4.html' },
  { file: 'printform 5.html' },
  { file: 'printform 6.html' },
  { file: 'printform 7.html' },
  { file: 'printform 8.html' },
  { file: 'eazm.ir_admin_printform.php_formid=q&id=114833.pdf', pdf: true },
  { file: 'eazm.ir_admin_printform.php_formid=q&id=115339.pdf', pdf: true },
];

let number = 0;
const WITH_PDF = process.argv.includes('--pdf'); // the PDFs only have a text layer: formulas, pictures and some questions are lost
for (const f of FILES) {
  if (f.pdf && !WITH_PDF) continue;
  const path = join(SRC, f.file);
  if (!existsSync(path)) {
    console.warn('missing', f.file);
    continue;
  }
  number += 1;
  const parsed = f.pdf ? parsePdf(path) : parseHtml(path);
  const issues = [];
  for (const q of parsed.questions) {
    if (q.options.length !== 5) issues.push(`Q${q.n}: ${q.options.length} options`);
    for (const d of [q.stem, ...q.options]) {
      const walk = (n) => {
        if (n.type === 'mathInline') {
          const err = content.mathError(n.attrs.latex);
          if (err) issues.push(`Q${q.n}: bad formula "${n.attrs.latex.slice(0, 60)}": ${err}`);
        }
        (n.content ?? []).forEach(walk);
      };
      walk(d);
    }
    if (q.missingFigures.length)
      issues.push(`Q${q.n}: missing picture(s) ${q.missingFigures.join(', ')}`);
  }
  const slug = String(number).padStart(2, '0');
  const sections = f.pdf
    ? [{ key: 'ALL', title: 'All questions', from: 1, to: parsed.questions.length }]
    : f.physicsFirst
      ? [
          { key: 'LOGIC', title: 'Logical reasoning & general knowledge', from: 1, to: 9 },
          { key: 'BIO', title: 'Biology', from: 10, to: 32 },
          { key: 'CHEM', title: 'Chemistry', from: 33, to: 47 },
          { key: 'PHYS', title: 'Physics', from: 48, to: 53 },
          { key: 'MATH', title: 'Mathematics', from: 54, to: 60 },
        ]
      : [
          { key: 'LOGIC', title: 'Logical reasoning & general knowledge', from: 1, to: 9 },
          { key: 'BIO', title: 'Biology', from: 10, to: 32 },
          { key: 'CHEM', title: 'Chemistry', from: 33, to: 47 },
          { key: 'MATH', title: 'Mathematics', from: 48, to: 54 },
          { key: 'PHYS', title: 'Physics', from: 55, to: 60 },
        ];
  const out = {
    format: 'exam-abad-source/1',
    title: `IMAT Mock Exam ${number}`,
    sourceFile: f.file,
    durationMinutes: 100,
    sections,
    questions: parsed.questions,
  };
  writeFileSync(join(OUT, `mock-${slug}.json`), JSON.stringify(out, null, 1));
  report.push(
    `mock-${slug} (${f.file}): ${parsed.questions.length} questions${issues.length ? `, ${issues.length} issue(s)` : ''}`,
  );
  for (const i of issues) report.push(`   - ${i}`);
}
console.log(report.join('\n'));

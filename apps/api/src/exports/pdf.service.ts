import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { createRequire } from 'node:module';
import { promises as fs } from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium, type Browser } from 'playwright-core';

/** Prints HTML to PDF with headless Chromium (the "Playwright worker"). KaTeX CSS/fonts are local files. */
@Injectable()
export class PdfService implements OnModuleDestroy {
  private readonly log = new Logger(PdfService.name);
  private browser: Browser | null = null;
  private katexCss: string | null = null;

  /** file:// URL of KaTeX's stylesheet (fonts load relative to it), never a CDN. */
  private katexCssUrl(): string {
    if (!this.katexCss) {
      const req = createRequire(require.resolve('@imat/content'));
      this.katexCss = pathToFileURL(
        path.join(path.dirname(req.resolve('katex')), 'katex.min.css'),
      ).href;
    }
    return this.katexCss;
  }

  private async launch(): Promise<Browser> {
    if (this.browser?.isConnected()) return this.browser;
    this.browser = await chromium.launch({
      executablePath: process.env.PDF_CHROMIUM_PATH || undefined,
      args: ['--no-sandbox', '--disable-dev-shm-usage', '--allow-file-access-from-files'],
    });
    return this.browser;
  }

  /** `body` is trusted, already-escaped HTML produced by our renderers. */
  async render(title: string, body: string): Promise<{ pdf: Buffer; html: string }> {
    const html = `<!doctype html><html lang="en" dir="ltr"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="script-src 'none'; object-src 'none'; frame-src 'none'; connect-src 'none'; base-uri 'none'; form-action 'none'">
<title>${title.replace(/[<&]/g, '')}</title>
<link rel="stylesheet" href="${this.katexCssUrl()}">
<style>${PRINT_CSS}</style></head><body>${body}</body></html>`;
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'imat-pdf-'));
    const file = path.join(dir, 'doc.html');
    await fs.writeFile(file, html, 'utf8');
    const browser = await this.launch();
    // Defence in depth: the document itself may not run script (the CSP meta above; Playwright's own evaluate is not
    // affected), and the page never needs the network (images are inlined, the KaTeX CSS is a local file), so it is
    // created offline: nothing in a document can reach the internal network or send data out.
    const context = await browser.newContext({ offline: true });
    const page = await context.newPage();
    try {
      await page.goto(pathToFileURL(file).href, { waitUntil: 'load' });
      await page.evaluate('document.fonts.ready');
      const pdf = await page.pdf({
        format: 'A4',
        printBackground: true,
        margin: { top: '16mm', bottom: '16mm', left: '14mm', right: '14mm' },
        displayHeaderFooter: true,
        headerTemplate: '<span></span>',
        footerTemplate:
          '<div style="font-size:8px;width:100%;text-align:center;color:#6b7280"><span class="pageNumber"></span> / <span class="totalPages"></span></div>',
      });
      return { pdf: Buffer.from(pdf), html };
    } finally {
      await page.close().catch(() => undefined);
      await context.close().catch(() => undefined);
      await fs.rm(dir, { recursive: true, force: true }).catch(() => undefined);
    }
  }

  async onModuleDestroy(): Promise<void> {
    await this.browser?.close().catch((e) => this.log.warn(String(e)));
  }
}

const PRINT_CSS = `
*{box-sizing:border-box}
body{font-family:Inter,"Helvetica Neue",Arial,sans-serif;font-size:11pt;line-height:1.45;color:#111827;margin:0}
h1{font-size:20pt;margin:0 0 4pt} h2{font-size:14pt;margin:18pt 0 6pt;border-bottom:1px solid #d1d5db;padding-bottom:3pt}
.muted{color:#6b7280;font-size:9.5pt}
.q{break-inside:avoid;margin:0 0 12pt}
.q .num{font-weight:700}
.opts{list-style:none;padding:0;margin:4pt 0 0 0}
.opts li{display:flex;gap:6pt;margin:2pt 0}
.opts .lab{font-weight:700;min-width:14pt}
.opts li.ok{color:#047857;font-weight:600}
.expl{margin-top:4pt;padding:5pt 8pt;background:#f3f4f6;border-radius:4pt;font-size:10pt}
.rich-content p{margin:0 0 4pt} .rich-content figure{margin:4pt 0} .rich-content img{max-width:100%;height:auto}
.math-block{margin:6pt 0;overflow:hidden}
.card{page-break-after:always;break-after:page}
.card:last-child{page-break-after:auto;break-after:auto}
table{border-collapse:collapse;width:100%;margin:8pt 0} th,td{border:1px solid #d1d5db;padding:4pt 6pt;text-align:left;font-size:10pt}
th{background:#f3f4f6} td.n,th.n{text-align:right}
.score{font-size:26pt;font-weight:700;margin:6pt 0}
.bar{height:9pt;background:#e5e7eb;border-radius:3pt;overflow:hidden;min-width:90pt}
.bar>i{display:block;height:100%;background:#4f46e5}
.kpis{display:flex;gap:10pt;margin:8pt 0}.kpi{flex:1;border:1px solid #d1d5db;border-radius:5pt;padding:6pt 8pt}
.kpi b{display:block;font-size:15pt}
`;

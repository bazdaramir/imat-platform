import { escapeHtml, renderMath } from './math';
import { sanitizeDoc } from './sanitize';
import type { ContentDoc, InlineNode } from './schema';

export interface RenderOptions {
  /** Builds the image URL for a media id (screen: API URL; PDF: signed/absolute URL). */
  mediaUrl: (mediaId: string) => string;
}

const MARK_TAG = { bold: 'strong', italic: 'em', subscript: 'sub', superscript: 'sup' } as const;

function inlineHtml(n: InlineNode): string {
  if (n.type === 'hardBreak') return '<br>';
  if (n.type === 'mathInline') {
    return `<span class="math math-inline" dir="ltr">${renderMath(n.attrs.latex, false)}</span>`;
  }
  let html = escapeHtml(n.text);
  for (const m of n.marks ?? []) html = `<${MARK_TAG[m.type]}>${html}</${MARK_TAG[m.type]}>`;
  return html;
}

/**
 * Safe HTML string renderer (used for PDF printing and server-side previews).
 * The input is re-sanitized, all text is escaped, math goes through KaTeX with trust:false.
 */
export function renderHtml(doc: unknown, opts: RenderOptions): string {
  const clean: ContentDoc = sanitizeDoc(doc);
  const body = clean.content
    .map((b) => {
      if (b.type === 'paragraph') return `<p>${(b.content ?? []).map(inlineHtml).join('')}</p>`;
      if (b.type === 'mathBlock') {
        return `<div class="math math-block" dir="ltr">${renderMath(b.attrs.latex, true)}</div>`;
      }
      const src = escapeHtml(opts.mediaUrl(b.attrs.mediaId));
      const width = b.attrs.width ? ` width="${b.attrs.width}"` : '';
      return `<figure class="content-image"><img src="${src}" alt="${escapeHtml(b.attrs.alt)}"${width} loading="lazy" decoding="async"></figure>`;
    })
    .join('');
  return `<div class="rich-content" dir="ltr">${body}</div>`;
}

import {
  LIMITS,
  MARK_TYPES,
  type BlockNode,
  type ContentDoc,
  type InlineNode,
  type MarkType,
  type TextNode,
} from './schema';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// C0 controls except \t \n; plus bidi overrides that could visually reorder text (LRO/RLO/PDF/LRE/RLE).
// eslint-disable-next-line no-control-regex
const BAD_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F‪-‮]/g;

const isObj = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

function cleanText(s: unknown, max: number): string {
  return typeof s === 'string' ? s.replace(BAD_CHARS, '').slice(0, max) : '';
}

function cleanMarks(marks: unknown): { type: MarkType }[] | undefined {
  if (!Array.isArray(marks)) return undefined;
  const seen = new Set<MarkType>();
  for (const m of marks) {
    if (isObj(m) && (MARK_TYPES as readonly string[]).includes(String(m.type)))
      seen.add(m.type as MarkType);
  }
  // sub & sup are mutually exclusive; keep the first.
  if (seen.has('subscript') && seen.has('superscript')) seen.delete('superscript');
  const out = MARK_TYPES.filter((t) => seen.has(t)).map((type) => ({ type }));
  return out.length ? out : undefined;
}

function cleanLatex(v: unknown): string {
  return cleanText(v, LIMITS.maxLatexLength).trim();
}

function cleanInline(nodes: unknown): InlineNode[] {
  if (!Array.isArray(nodes)) return [];
  const out: InlineNode[] = [];
  for (const n of nodes.slice(0, LIMITS.maxInlinePerParagraph)) {
    if (!isObj(n)) continue;
    if (n.type === 'text') {
      const text = cleanText(n.text, LIMITS.maxTextLength);
      if (!text) continue;
      const marks = cleanMarks(n.marks);
      const node: TextNode = marks ? { type: 'text', text, marks } : { type: 'text', text };
      // Merge adjacent text nodes with identical marks (canonical form → stable equality).
      const prev = out[out.length - 1];
      if (
        prev?.type === 'text' &&
        JSON.stringify(prev.marks ?? []) === JSON.stringify(node.marks ?? [])
      ) {
        prev.text += node.text;
      } else out.push(node);
    } else if (n.type === 'mathInline') {
      const latex = cleanLatex(isObj(n.attrs) ? n.attrs.latex : '');
      if (latex) out.push({ type: 'mathInline', attrs: { latex } });
    } else if (n.type === 'hardBreak') {
      out.push({ type: 'hardBreak' });
    }
    // anything else (html, script, link, mention, …) is dropped
  }
  return out;
}

function cleanBlock(n: unknown): BlockNode | null {
  if (!isObj(n)) return null;
  switch (n.type) {
    case 'paragraph': {
      const content = cleanInline(n.content);
      return content.length ? { type: 'paragraph', content } : { type: 'paragraph' };
    }
    case 'mathBlock': {
      const latex = cleanLatex(isObj(n.attrs) ? n.attrs.latex : '');
      return latex ? { type: 'mathBlock', attrs: { latex } } : null;
    }
    case 'image': {
      const a = isObj(n.attrs) ? n.attrs : {};
      const mediaId =
        typeof a.mediaId === 'string' && UUID_RE.test(a.mediaId) ? a.mediaId.toLowerCase() : null;
      if (!mediaId) return null;
      const w = Number(a.width);
      const width =
        Number.isFinite(w) && w >= 16 && w <= LIMITS.maxImageWidth ? Math.round(w) : null;
      return {
        type: 'image',
        attrs: { mediaId, alt: cleanText(a.alt, LIMITS.maxAltLength), width },
      };
    }
    default:
      // Unknown block (heading, codeBlock, html, iframe…) → keep its text only, as a paragraph.
      if (Array.isArray(n.content)) {
        const content = cleanInline(n.content);
        return content.length ? { type: 'paragraph', content } : null;
      }
      return null;
  }
}

/**
 * Whitelisting sanitizer. Accepts anything (untrusted JSON from the client) and returns a
 * canonical, safe ContentDoc. Leading/trailing empty paragraphs are trimmed.
 */
export function sanitizeDoc(input: unknown): ContentDoc {
  const raw = isObj(input) && Array.isArray(input.content) ? input.content : [];
  const blocks = raw
    .slice(0, LIMITS.maxBlocks)
    .map(cleanBlock)
    .filter((b): b is BlockNode => b !== null);
  const isEmptyPara = (b: BlockNode) => b.type === 'paragraph' && !b.content?.length;
  while (blocks.length && isEmptyPara(blocks[0]!)) blocks.shift();
  while (blocks.length && isEmptyPara(blocks[blocks.length - 1]!)) blocks.pop();
  return { type: 'doc', content: blocks.length ? blocks : [{ type: 'paragraph' }] };
}

/** True when the doc has no visible content (no text, math or image). */
export function isEmptyDoc(doc: ContentDoc): boolean {
  return !doc.content.some(
    (b) =>
      b.type !== 'paragraph' ||
      (b.content ?? []).some(
        (i) => i.type === 'mathInline' || (i.type === 'text' && i.text.trim()),
      ),
  );
}

export function docHasImage(doc: ContentDoc | null | undefined): boolean {
  return !!doc?.content.some((b) => b.type === 'image');
}

export function mediaIds(doc: ContentDoc | null | undefined): string[] {
  return (doc?.content ?? []).flatMap((b) => (b.type === 'image' ? [b.attrs.mediaId] : []));
}

/** Plain text for full-text search (math kept as its LaTeX source). */
export function plainText(doc: ContentDoc | null | undefined): string {
  if (!doc) return '';
  return doc.content
    .map((b) => {
      if (b.type === 'mathBlock') return b.attrs.latex;
      if (b.type === 'image') return b.attrs.alt;
      return (b.content ?? [])
        .map((i) => (i.type === 'text' ? i.text : i.type === 'mathInline' ? i.attrs.latex : ' '))
        .join('');
    })
    .join('\n')
    .trim();
}

/** JSON with object keys sorted — PostgreSQL jsonb does not preserve key order. */
export function canonicalJson(v: unknown): string {
  return JSON.stringify(v ?? null, (_k, val: unknown) =>
    val && typeof val === 'object' && !Array.isArray(val)
      ? Object.fromEntries(
          Object.entries(val as Record<string, unknown>).sort(([a], [b]) =>
            a < b ? -1 : a > b ? 1 : 0,
          ),
        )
      : val,
  );
}

/** Canonical, key-order-independent comparison (both sides must already be sanitized). */
export function docsEqual(a: unknown, b: unknown): boolean {
  return canonicalJson(a) === canonicalJson(b);
}

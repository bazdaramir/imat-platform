/**
 * Question content model (Stage 2). Stored as Tiptap/ProseMirror JSON — never as raw HTML.
 *
 *   doc        → block+
 *   block      → paragraph | mathBlock | image
 *   paragraph  → inline*
 *   inline     → text (marks: bold | italic | subscript | superscript) | mathInline | hardBreak
 *
 * Anything else is dropped by `sanitizeDoc` (whitelist).
 */

export const MARK_TYPES = ['bold', 'italic', 'subscript', 'superscript'] as const;
export type MarkType = (typeof MARK_TYPES)[number];

export interface TextNode {
  type: 'text';
  text: string;
  marks?: { type: MarkType }[];
}
export interface MathInlineNode {
  type: 'mathInline';
  attrs: { latex: string };
}
export interface HardBreakNode {
  type: 'hardBreak';
}
export type InlineNode = TextNode | MathInlineNode | HardBreakNode;

export interface ParagraphNode {
  type: 'paragraph';
  content?: InlineNode[];
}
export interface MathBlockNode {
  type: 'mathBlock';
  attrs: { latex: string };
}
export interface ImageNode {
  type: 'image';
  attrs: { mediaId: string; alt: string; width?: number | null };
}
export type BlockNode = ParagraphNode | MathBlockNode | ImageNode;

export interface ContentDoc {
  type: 'doc';
  content: BlockNode[];
}

/** CR-02: 3–7 options per question; labels are derived from position, never stored. */
export const MIN_OPTIONS = 3;
export const MAX_OPTIONS = 7;
export const DEFAULT_OPTIONS = 5;
const LABEL_LETTERS = 'ABCDEFG';

/** "A", "B", … for the option at 0-based position `index`. */
export function optionLabel(index: number): string {
  return LABEL_LETTERS[index] ?? String(index + 1);
}

export interface QuestionOption {
  /** Stable UUID: survives reordering/shuffling and is what answers refer to. */
  id: string;
  body: ContentDoc;
}

/** Limits that keep content (and KaTeX work) bounded. */
export const LIMITS = {
  maxLatexLength: 2000,
  maxTextLength: 20_000,
  maxBlocks: 200,
  maxInlinePerParagraph: 500,
  maxAltLength: 300,
  maxImageWidth: 2000,
} as const;

export function emptyDoc(): ContentDoc {
  return { type: 'doc', content: [{ type: 'paragraph' }] };
}

/** Convenience for tests/seeds: a doc with one paragraph of plain text. */
export function textDoc(text: string): ContentDoc {
  return {
    type: 'doc',
    content: [{ type: 'paragraph', content: text ? [{ type: 'text', text }] : [] }],
  };
}

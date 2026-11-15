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

export const OPTION_LABELS = ['A', 'B', 'C', 'D', 'E'] as const;
export type OptionLabel = (typeof OPTION_LABELS)[number];

export interface QuestionOption {
  label: OptionLabel;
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

/**
 * Placeholder for Stage 2 (question content).
 * Will contain: Tiptap JSON schema (doc → paragraph, marks bold/italic/sub/sup, mathInline,
 * mathBlock, image), the whitelisting renderer (React + HTML string for PDF) and the KaTeX config.
 */

/** KaTeX options decided in §3.1 — fixed here so Stage 2 imports them from one place. */
export const KATEX_OPTIONS = {
  trust: false,
  strict: 'warn',
  maxExpand: 1000,
  maxSize: 10,
  throwOnError: false,
} as const;

/** Node types the renderer will accept; anything else is dropped. */
export const ALLOWED_NODE_TYPES = [
  'doc',
  'paragraph',
  'text',
  'hardBreak',
  'mathInline',
  'mathBlock',
  'image',
] as const;

export const ALLOWED_MARKS = ['bold', 'italic', 'subscript', 'superscript'] as const;

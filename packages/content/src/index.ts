export * from './schema';
export * from './sanitize';
export * from './math';
export * from './html';

/** Node types the renderer accepts; anything else is dropped. */
export const ALLOWED_NODE_TYPES = [
  'doc',
  'paragraph',
  'text',
  'hardBreak',
  'mathInline',
  'mathBlock',
  'image',
] as const;

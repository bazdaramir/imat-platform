import { useEffect, useMemo, useState, type MouseEvent } from 'react';
import { mergeAttributes, Node } from '@tiptap/core';
import { NodeViewWrapper, ReactNodeViewRenderer, type NodeViewProps } from '@tiptap/react';
import { Trash2 } from 'lucide-react';
import { renderMath } from '@imat/content';
import { cn, t } from '@imat/ui';
import { MathDialog } from './MathDialog';

// ───────────── Math (inline + block) ─────────────

function MathView({ node, updateAttributes, deleteNode, selected, editor, getPos }: NodeViewProps) {
  const latex = String(node.attrs.latex ?? '');
  const isBlock = node.type.name === 'mathBlock';
  const [open, setOpen] = useState(latex === '');
  const html = useMemo(() => (latex ? renderMath(latex, isBlock) : ''), [latex, isBlock]);

  useEffect(() => {
    if (latex === '') setOpen(true);
  }, [latex]);

  const close = () => {
    setOpen(false);
    if (!latex) deleteNode();
  };
  const save = (next: string, display: boolean) => {
    setOpen(false);
    if (display === isBlock) {
      updateAttributes({ latex: next });
      return;
    }
    // Switch inline ↔ block by replacing the node.
    const pos = typeof getPos === 'function' ? getPos() : null;
    if (pos === null || pos === undefined) return;
    editor
      .chain()
      .focus()
      .deleteRange({ from: pos, to: pos + node.nodeSize })
      .insertContentAt(pos, { type: display ? 'mathBlock' : 'mathInline', attrs: { latex: next } })
      .run();
  };

  return (
    <NodeViewWrapper
      as={isBlock ? 'div' : 'span'}
      className={cn(
        'cursor-pointer rounded px-0.5 transition-colors hover:bg-brand-50',
        isBlock ? 'my-2 block overflow-x-auto py-1 text-center' : 'inline-block align-middle',
        selected && 'bg-brand-100 ring-2 ring-brand-500',
      )}
      contentEditable={false}
      data-testid={isBlock ? 'editor-math-block' : 'editor-math-inline'}
      onClick={(e: MouseEvent<HTMLElement>) => {
        // React events bubble out of the dialog's portal; only clicks on the formula itself open it.
        if (e.currentTarget.contains(e.target as HTMLElement)) setOpen(true);
      }}
      title={latex}
    >
      <span dir="ltr" className="math" dangerouslySetInnerHTML={{ __html: html || '&#8203;' }} />
      <MathDialog
        open={open}
        initialLatex={latex}
        initialDisplay={isBlock}
        onSave={save}
        onClose={close}
      />
    </NodeViewWrapper>
  );
}

const latexAttr = {
  latex: {
    default: '',
    parseHTML: (el: HTMLElement) => el.getAttribute('data-latex') ?? '',
    renderHTML: (attrs: Record<string, unknown>) => ({ 'data-latex': String(attrs.latex ?? '') }),
  },
};

export const MathInline = Node.create({
  name: 'mathInline',
  group: 'inline',
  inline: true,
  atom: true,
  selectable: true,
  addAttributes: () => latexAttr,
  parseHTML: () => [{ tag: 'span[data-math-inline]' }],
  renderHTML: ({ HTMLAttributes }) => [
    'span',
    mergeAttributes({ 'data-math-inline': '' }, HTMLAttributes),
  ],
  addNodeView: () => ReactNodeViewRenderer(MathView),
  addKeyboardShortcuts() {
    return {
      'Mod-m': () =>
        this.editor
          .chain()
          .focus()
          .insertContent({ type: 'mathInline', attrs: { latex: '' } })
          .run(),
    };
  },
});

export const MathBlock = Node.create({
  name: 'mathBlock',
  group: 'block',
  atom: true,
  selectable: true,
  addAttributes: () => latexAttr,
  parseHTML: () => [{ tag: 'div[data-math-block]' }],
  renderHTML: ({ HTMLAttributes }) => [
    'div',
    mergeAttributes({ 'data-math-block': '' }, HTMLAttributes),
  ],
  addNodeView: () => ReactNodeViewRenderer(MathView),
});

// ───────────── Image ─────────────

function ImageView({ node, updateAttributes, deleteNode, selected }: NodeViewProps) {
  const { mediaId, alt, width } = node.attrs as {
    mediaId: string;
    alt: string;
    width: number | null;
  };
  return (
    <NodeViewWrapper
      className={cn(
        'my-3 rounded-lg border p-2',
        selected ? 'border-brand-500' : 'border-transparent hover:border-line',
      )}
      contentEditable={false}
      data-testid="editor-image"
    >
      <img
        src={`/api/v1/media/${mediaId}`}
        alt={alt}
        style={{ width: width ? `${width}px` : undefined }}
        className="mx-auto block h-auto max-w-full"
        draggable={false}
      />
      <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
        <input
          value={alt}
          onChange={(e) => updateAttributes({ alt: e.target.value.slice(0, 300) })}
          placeholder={t('editor.altText')}
          aria-label={t('editor.altText')}
          className="h-8 flex-1 rounded-md border border-line px-2 text-xs"
        />
        <select
          value={width ?? ''}
          onChange={(e) =>
            updateAttributes({ width: e.target.value ? Number(e.target.value) : null })
          }
          aria-label={t('editor.imageWidth')}
          className="h-8 rounded-md border border-line px-2 text-xs"
        >
          <option value="">{t('editor.fullWidth')}</option>
          {[200, 300, 400, 600].map((w) => (
            <option key={w} value={w}>
              {w}px
            </option>
          ))}
        </select>
        <button
          type="button"
          onClick={() => deleteNode()}
          className="inline-flex h-8 items-center gap-1 rounded-md px-2 text-danger-ink hover:bg-danger/10"
        >
          <Trash2 className="h-3.5 w-3.5" /> {t('common.delete')}
        </button>
      </div>
    </NodeViewWrapper>
  );
}

export const ImageNode = Node.create({
  name: 'image',
  group: 'block',
  atom: true,
  draggable: true,
  selectable: true,
  addAttributes: () => ({
    mediaId: { default: null },
    alt: { default: '' },
    width: { default: null },
  }),
  // Pasted <img> tags from other sites are NOT accepted: images must be uploaded (no hot-linking).
  parseHTML: () => [],
  renderHTML: ({ HTMLAttributes }) => [
    'div',
    mergeAttributes({ 'data-image': '' }, { 'data-media-id': HTMLAttributes.mediaId }),
  ],
  addNodeView: () => ReactNodeViewRenderer(ImageView),
});

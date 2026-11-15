import { useRef, useState } from 'react';
import { EditorContent, useEditor, type Editor } from '@tiptap/react';
import Document from '@tiptap/extension-document';
import Paragraph from '@tiptap/extension-paragraph';
import Text from '@tiptap/extension-text';
import Bold from '@tiptap/extension-bold';
import Italic from '@tiptap/extension-italic';
import Subscript from '@tiptap/extension-subscript';
import Superscript from '@tiptap/extension-superscript';
import HardBreak from '@tiptap/extension-hard-break';
import History from '@tiptap/extension-history';
import Placeholder from '@tiptap/extension-placeholder';
import {
  Bold as BoldIcon,
  ImagePlus,
  Italic as ItalicIcon,
  Loader2,
  Redo2,
  Sigma,
  SquareFunction,
  Subscript as SubIcon,
  Superscript as SupIcon,
  Undo2,
  type LucideIcon,
} from 'lucide-react';
import type { MediaDto } from '@imat/shared';
import type { ContentDoc } from '@imat/content';
import { api, ApiError, cn, t, useToast } from '@imat/ui';
import { ImageNode, MathBlock, MathInline } from './nodes';

/** Only the whitelisted schema of @imat/content: no headings, lists, links, code, tables or HTML. */
export const editorExtensions = (placeholder: string) => [
  Document,
  Paragraph,
  Text,
  Bold,
  Italic,
  Subscript.extend({ excludes: 'superscript' }),
  Superscript.extend({ excludes: 'subscript' }),
  HardBreak,
  History,
  MathInline,
  MathBlock,
  ImageNode,
  Placeholder.configure({ placeholder }),
];

function ToolButton({
  icon: Icon,
  label,
  active,
  onClick,
  disabled,
  testId,
}: {
  icon: LucideIcon;
  label: string;
  active?: boolean;
  onClick: () => void;
  disabled?: boolean;
  testId?: string;
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      aria-pressed={active}
      disabled={disabled}
      data-testid={testId}
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
      className={cn(
        'inline-flex h-8 w-8 items-center justify-center rounded-md text-ink-muted transition-colors hover:bg-surface-sunken hover:text-ink disabled:opacity-40',
        active && 'bg-brand-50 text-brand-700',
      )}
    >
      <Icon className="h-4 w-4" />
    </button>
  );
}

export async function uploadImage(file: File): Promise<MediaDto> {
  const fd = new FormData();
  fd.append('file', file);
  return api<MediaDto>('/admin/media', { method: 'POST', body: fd });
}

function Toolbar({ editor, compact }: { editor: Editor; compact?: boolean }) {
  const toast = useToast();
  const file = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);

  const onFile = async (f: File | undefined) => {
    if (!f) return;
    setUploading(true);
    try {
      const m = await uploadImage(f);
      editor
        .chain()
        .focus()
        // Block atoms are followed by a paragraph so the cursor moves past them (otherwise the
        // next insert would replace the selected block).
        .insertContent([
          { type: 'image', attrs: { mediaId: m.id, alt: '', width: null } },
          { type: 'paragraph' },
        ])
        .run();
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : String(e));
    } finally {
      setUploading(false);
      if (file.current) file.current.value = '';
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-0.5 border-b border-line px-1.5 py-1">
      <ToolButton
        icon={BoldIcon}
        label={t('editor.bold')}
        active={editor.isActive('bold')}
        onClick={() => editor.chain().focus().toggleBold().run()}
      />
      <ToolButton
        icon={ItalicIcon}
        label={t('editor.italic')}
        active={editor.isActive('italic')}
        onClick={() => editor.chain().focus().toggleItalic().run()}
      />
      <ToolButton
        icon={SubIcon}
        label={t('editor.subscript')}
        active={editor.isActive('subscript')}
        onClick={() => editor.chain().focus().toggleSubscript().run()}
      />
      <ToolButton
        icon={SupIcon}
        label={t('editor.superscript')}
        active={editor.isActive('superscript')}
        onClick={() => editor.chain().focus().toggleSuperscript().run()}
      />
      <span className="mx-1 h-5 w-px bg-line" aria-hidden />
      <ToolButton
        icon={Sigma}
        label={t('editor.inlineFormula')}
        testId="insert-math"
        onClick={() =>
          editor
            .chain()
            .focus()
            .insertContent({ type: 'mathInline', attrs: { latex: '' } })
            .run()
        }
      />
      {!compact ? (
        <ToolButton
          icon={SquareFunction}
          label={t('editor.blockFormula')}
          onClick={() =>
            editor
              .chain()
              .focus()
              .insertContent([{ type: 'mathBlock', attrs: { latex: '' } }, { type: 'paragraph' }])
              .run()
          }
        />
      ) : null}
      <ToolButton
        icon={uploading ? Loader2 : ImagePlus}
        label={t('editor.image')}
        disabled={uploading}
        testId="insert-image"
        onClick={() => file.current?.click()}
      />
      <input
        ref={file}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif"
        className="hidden"
        data-testid="image-file"
        onChange={(e) => void onFile(e.target.files?.[0])}
      />
      <span className="flex-1" />
      <ToolButton
        icon={Undo2}
        label={t('editor.undo')}
        disabled={!editor.can().undo()}
        onClick={() => editor.chain().focus().undo().run()}
      />
      <ToolButton
        icon={Redo2}
        label={t('editor.redo')}
        disabled={!editor.can().redo()}
        onClick={() => editor.chain().focus().redo().run()}
      />
    </div>
  );
}

/**
 * Question-content editor (A5). Uncontrolled: `initial` is read once — remount with a new `key`
 * to load different content. Always LTR.
 */
export function RichEditor({
  initial,
  onChange,
  placeholder,
  compact,
  invalid,
  testId,
}: {
  initial: ContentDoc | null;
  onChange: (doc: ContentDoc) => void;
  placeholder: string;
  compact?: boolean;
  invalid?: boolean;
  testId?: string;
}) {
  const editor = useEditor({
    extensions: editorExtensions(placeholder),
    content: initial ?? { type: 'doc', content: [{ type: 'paragraph' }] },
    editorProps: {
      attributes: {
        dir: 'ltr',
        class: cn(
          'prose-editor min-h-[3rem] px-3 py-2 text-[15px] leading-relaxed focus:outline-none',
          compact ? 'min-h-[2.5rem]' : 'min-h-[6rem]',
        ),
        ...(testId ? { 'data-testid': testId } : {}),
      },
    },
    onUpdate: ({ editor: e }) => onChange(e.getJSON() as ContentDoc),
  });

  return (
    <div
      className={cn(
        'overflow-hidden rounded-lg border bg-surface focus-within:border-brand-500 focus-within:ring-2 focus-within:ring-brand-200',
        invalid ? 'border-danger' : 'border-line',
      )}
      dir="ltr"
    >
      {editor ? <Toolbar editor={editor} compact={compact} /> : null}
      <EditorContent editor={editor} />
    </div>
  );
}

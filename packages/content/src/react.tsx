import { Fragment, memo, useMemo, type ReactNode } from 'react';
import DOMPurify from 'dompurify';
import { renderMath } from './math';
import { sanitizeDoc } from './sanitize';
import type { InlineNode } from './schema';

/** KaTeX output is trusted (trust:false), but is still passed through DOMPurify (defence in depth, §3.7). */
function MathHtml({ latex, display }: { latex: string; display: boolean }) {
  const html = useMemo(
    () =>
      DOMPurify.sanitize(renderMath(latex, display), {
        USE_PROFILES: { html: true, svg: true, mathMl: true },
      }),
    [latex, display],
  );
  const Tag = display ? 'div' : 'span';
  return (
    <Tag
      className={display ? 'math math-block' : 'math math-inline'}
      dir="ltr"
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}

function Inline({ node }: { node: InlineNode }) {
  if (node.type === 'hardBreak') return <br />;
  if (node.type === 'mathInline') return <MathHtml latex={node.attrs.latex} display={false} />;
  let el: ReactNode = node.text;
  for (const m of node.marks ?? []) {
    if (m.type === 'bold') el = <strong>{el}</strong>;
    else if (m.type === 'italic') el = <em>{el}</em>;
    else if (m.type === 'subscript') el = <sub>{el}</sub>;
    else if (m.type === 'superscript') el = <sup>{el}</sup>;
  }
  return <>{el}</>;
}

/**
 * Renders question content (stem, option, explanation). Always LTR (§3.5). Accepts untrusted JSON:
 * it is sanitized again before rendering.
 */
export const RichContent = memo(function RichContent({
  doc,
  mediaUrl,
  className,
  inline,
}: {
  doc: unknown;
  mediaUrl: (mediaId: string) => string;
  className?: string;
  /** Render a single paragraph without block margins (options). */
  inline?: boolean;
}) {
  const clean = useMemo(() => sanitizeDoc(doc), [doc]);
  return (
    <div
      className={['rich-content', inline ? 'rich-content-inline' : '', className ?? ''].join(' ')}
      dir="ltr"
      lang="en"
    >
      {clean.content.map((b, i) => {
        if (b.type === 'paragraph') {
          return (
            <p key={i}>
              {(b.content ?? []).map((n, j) => (
                <Fragment key={j}>
                  <Inline node={n} />
                </Fragment>
              ))}
            </p>
          );
        }
        if (b.type === 'mathBlock') return <MathHtml key={i} latex={b.attrs.latex} display />;
        return (
          <figure key={i} className="content-image">
            <img
              src={mediaUrl(b.attrs.mediaId)}
              alt={b.attrs.alt}
              width={b.attrs.width ?? undefined}
              loading="lazy"
              decoding="async"
            />
          </figure>
        );
      })}
    </div>
  );
});

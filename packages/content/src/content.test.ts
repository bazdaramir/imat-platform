// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import {
  docHasImage,
  docsEqual,
  isEmptyDoc,
  mathError,
  mediaIds,
  plainText,
  renderHtml,
  renderMath,
  sanitizeDoc,
  textDoc,
} from './index';
import { MEDIA, PHYSICS_DOC } from './fixtures';

const mediaUrl = (id: string) => `/api/v1/media/${id}`;

describe('sanitizeDoc', () => {
  it('keeps valid content unchanged (round-trip is stable)', () => {
    const once = sanitizeDoc(PHYSICS_DOC);
    expect(once).toEqual(PHYSICS_DOC);
    expect(docsEqual(sanitizeDoc(once), once)).toBe(true);
  });

  it('drops unknown nodes, marks and attributes', () => {
    const out = sanitizeDoc({
      type: 'doc',
      content: [
        { type: 'html', html: '<script>alert(1)</script>' },
        { type: 'iframe', attrs: { src: 'javascript:alert(1)' } },
        {
          type: 'paragraph',
          attrs: { onclick: 'alert(1)', style: 'x' },
          content: [
            {
              type: 'text',
              text: 'hi',
              marks: [{ type: 'link', attrs: { href: 'javascript:alert(1)' } }, { type: 'bold' }],
            },
            { type: 'image', attrs: { src: 'x', onerror: 'alert(1)' } },
            { type: 'mention', attrs: { id: 1 } },
          ],
        },
        { type: 'image', attrs: { mediaId: 'javascript:alert(1)', alt: 'x' } },
        {
          type: 'image',
          attrs: { mediaId: MEDIA, alt: 'ok', onerror: 'alert(1)', src: 'http://evil' },
        },
        { type: 'heading', content: [{ type: 'text', text: 'Title' }] },
      ],
    });
    expect(out).toEqual({
      type: 'doc',
      content: [
        { type: 'paragraph', content: [{ type: 'text', text: 'hi', marks: [{ type: 'bold' }] }] },
        { type: 'image', attrs: { mediaId: MEDIA, alt: 'ok', width: null } },
        { type: 'paragraph', content: [{ type: 'text', text: 'Title' }] },
      ],
    });
  });

  it('accepts garbage without throwing', () => {
    for (const g of [null, undefined, 42, 'x', [], { content: 'x' }, { content: [null, 1, 'a'] }]) {
      expect(sanitizeDoc(g)).toEqual({ type: 'doc', content: [{ type: 'paragraph' }] });
    }
  });

  it('strips bidi override and control characters', () => {
    const out = sanitizeDoc(textDoc('I am \u202EMani.\u0007'));
    expect(plainText(out)).toBe('I am Mani.');
  });

  it('merges adjacent text with the same marks (canonical form)', () => {
    const out = sanitizeDoc({
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [
            { type: 'text', text: 'a' },
            { type: 'text', text: 'b' },
          ],
        },
      ],
    });
    expect(out.content[0]).toEqual({ type: 'paragraph', content: [{ type: 'text', text: 'ab' }] });
  });

  it('helpers', () => {
    expect(isEmptyDoc(sanitizeDoc({}))).toBe(true);
    expect(isEmptyDoc(textDoc('x'))).toBe(false);
    expect(docHasImage(PHYSICS_DOC)).toBe(true);
    expect(mediaIds(PHYSICS_DOC)).toEqual([MEDIA]);
    expect(plainText(PHYSICS_DOC)).toContain('f(x) = x^2 + 5x');
    expect(plainText(PHYSICS_DOC)).toContain('\\ce{2H2 + O2 -> 2H2O}');
  });
});

describe('XSS payloads are neutralized in rendered HTML', () => {
  const payloads = [
    '<script>alert(1)</script>',
    '<img src=x onerror=alert(1)>',
    '"><svg onload=alert(1)>',
    'javascript:alert(1)',
    '<a href="javascript:alert(1)">x</a>',
    '<iframe src="javascript:alert(1)"></iframe>',
  ];
  const latexPayloads = [
    '\\href{javascript:alert(1)}{click}',
    '\\url{javascript:alert(1)}',
    '\\htmlClass{x}{y}',
    '\\htmlStyle{background:url(javascript:alert(1))}{y}',
    '\\htmlData{onload=alert(1)}{y}',
    '\\includegraphics{http://evil.example/x.png}',
    '<script>alert(1)</script>',
    '\\def\\a{\\a\\a}\\a',
  ];

  /** Parses the HTML like a browser would and inspects real elements/attributes. */
  const assertSafe = (html: string) => {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    expect(doc.querySelector('script, iframe, object, embed, link, meta, style')).toBeNull();
    for (const el of Array.from(doc.querySelectorAll('*'))) {
      for (const attr of Array.from(el.attributes)) {
        expect(attr.name, `event handler on <${el.tagName}>`).not.toMatch(/^on/i);
        if (['href', 'src', 'xlink:href', 'action'].includes(attr.name)) {
          expect(attr.value).not.toMatch(/^s*javascript:/i);
          expect(attr.value).not.toContain('evil.example');
        }
      }
    }
    expect(doc.querySelector('a')).toBeNull();
  };

  it.each(payloads)('text payload %s', (p) => {
    const html = renderHtml(textDoc(p), { mediaUrl });
    assertSafe(html);
    if (p.includes('<')) expect(html).toContain('&lt;');
  });

  it.each(latexPayloads)('LaTeX payload %s', (p) => {
    const html = renderHtml(
      { type: 'doc', content: [{ type: 'mathBlock', attrs: { latex: p } }] },
      { mediaUrl },
    );
    assertSafe(html);
  });

  it('alt text and media URLs are escaped', () => {
    const html = renderHtml(
      {
        type: 'doc',
        content: [{ type: 'image', attrs: { mediaId: MEDIA, alt: '"><script>alert(1)</script>' } }],
      },
      { mediaUrl: () => '/x?a="onerror=alert(1)' },
    );
    assertSafe(html);
  });
});

describe('rendering', () => {
  it('renders math, chemistry (mhchem) and images', () => {
    const html = renderHtml(PHYSICS_DOC, { mediaUrl });
    expect(html).toContain('class="katex"');
    expect(html).toContain(`src="/api/v1/media/${MEDIA}"`);
    expect(html).toContain('<strong> and H</strong><sub>2</sub>O.');
    expect(html).not.toContain('math-error');
    expect(renderMath('\\ce{H2O}')).toContain('katex');
    expect(html.startsWith('<div class="rich-content" dir="ltr">')).toBe(true);
  });

  it('reports LaTeX errors for the editor preview', () => {
    expect(mathError('x^2')).toBeNull();
    expect(mathError('\\frac{1}{')).toMatch(/Expected/i);
  });

  it('keeps English punctuation as plain LTR text', () => {
    expect(renderHtml(textDoc('I am Mani.'), { mediaUrl })).toBe(
      '<div class="rich-content" dir="ltr"><p>I am Mani.</p></div>',
    );
  });
});

describe('docsEqual', () => {
  it('ignores object key order (jsonb reorders keys)', () => {
    expect(docsEqual({ type: 'text', text: 'a' }, { text: 'a', type: 'text' })).toBe(true);
    expect(docsEqual({ type: 'text', text: 'a' }, { type: 'text', text: 'b' })).toBe(false);
  });
});

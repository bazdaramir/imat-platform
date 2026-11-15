// @vitest-environment jsdom
import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { RichContent } from './react';
import { PHYSICS_DOC } from './fixtures';

const mediaUrl = (id: string) => `/api/v1/media/${id}`;

describe('<RichContent>', () => {
  it('renders sanitized content with KaTeX and images', () => {
    const { container } = render(<RichContent doc={PHYSICS_DOC} mediaUrl={mediaUrl} />);
    expect(container.querySelector('.rich-content')?.getAttribute('dir')).toBe('ltr');
    expect(container.querySelectorAll('.katex').length).toBeGreaterThanOrEqual(3);
    expect(container.querySelector('img')?.getAttribute('src')).toMatch(/^\/api\/v1\/media\//);
    expect(container.querySelector('sub')?.textContent).toBe('2');
  });

  it('never creates script elements or event handlers', () => {
    const { container } = render(
      <RichContent
        doc={{
          type: 'doc',
          content: [
            {
              type: 'paragraph',
              content: [
                { type: 'text', text: '<img src=x onerror=alert(1)><script>alert(1)</script>' },
              ],
            },
            { type: 'html', html: '<script>alert(2)</script>' },
            { type: 'mathBlock', attrs: { latex: '\\href{javascript:alert(1)}{x}' } },
          ],
        }}
        mediaUrl={mediaUrl}
      />,
    );
    expect(container.querySelector('script')).toBeNull();
    expect(container.querySelector('img')).toBeNull();
    expect(container.querySelector('a')).toBeNull();
    for (const el of Array.from(container.querySelectorAll('*')))
      for (const a of Array.from(el.attributes)) expect(a.name).not.toMatch(/^on/i);
    expect(container.textContent).toContain('<script>alert(1)</script>');
  });
});

import type { ContentDoc } from './schema';

export const MEDIA = '01a1dee1-d6d4-7f42-892c-56a15b02e1c4';

/** A realistic physics/chemistry/math stem with an image. */
export const PHYSICS_DOC: ContentDoc = {
  type: 'doc',
  content: [
    {
      type: 'paragraph',
      content: [
        { type: 'text', text: 'A ball of mass ' },
        { type: 'mathInline', attrs: { latex: 'm = 2\\,\\text{kg}' } },
        { type: 'text', text: ' falls. Given ' },
        { type: 'mathInline', attrs: { latex: 'f(x) = x^2 + 5x' } },
        { type: 'text', text: ' and H', marks: [{ type: 'bold' }] },
        { type: 'text', text: '2', marks: [{ type: 'subscript' }] },
        { type: 'text', text: 'O.' },
      ],
    },
    { type: 'mathBlock', attrs: { latex: '\\ce{2H2 + O2 -> 2H2O}' } },
    { type: 'image', attrs: { mediaId: MEDIA, alt: 'Diagram', width: 400 } },
  ],
};

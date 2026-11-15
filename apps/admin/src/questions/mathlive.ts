import { MathfieldElement } from 'mathlive';

let configured = false;

/**
 * MathLive must never fetch anything from a CDN (rule 5): fonts are copied to
 * /mathlive/fonts by scripts/copy-mathlive-assets.mjs and sounds are disabled.
 */
export function setupMathLive(): typeof MathfieldElement {
  if (!configured) {
    MathfieldElement.fontsDirectory = '/mathlive/fonts';
    MathfieldElement.soundsDirectory = null;
    MathfieldElement.plonkSound = null;
    MathfieldElement.keypressSound = null;
    configured = true;
  }
  return MathfieldElement;
}

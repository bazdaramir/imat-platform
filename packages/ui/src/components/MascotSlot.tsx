import { useState } from 'react';
import { cn } from '../cn';

/**
 * Configurable places for the client's "Potato" mascot (G3).
 * Drop files into `<app>/public/assets/mascot/{slot}.svg` (or .png); a missing file renders nothing.
 */
export type MascotSlotName =
  'login' | 'empty' | 'exam-finished' | 'results' | 'not-found' | 'error';

const EXTS = ['svg', 'png'] as const;

export function MascotSlot({
  slot,
  className,
  alt = '',
}: {
  slot: MascotSlotName;
  className?: string;
  alt?: string;
}) {
  const [i, setI] = useState(0);
  if (i >= EXTS.length) return null;
  return (
    <img
      key={i}
      src={`/assets/mascot/${slot}.${EXTS[i]}`}
      alt={alt}
      data-mascot-slot={slot}
      className={cn('pointer-events-none select-none', className)}
      onError={() => setI((n) => n + 1)}
      draggable={false}
    />
  );
}

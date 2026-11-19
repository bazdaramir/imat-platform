import { cn } from '../cn';

/** The institute's logo (the potato in its graduation cap). The image lives in `public/assets/logo.png`. */
export function BrandMark({ className, size = 40 }: { className?: string; size?: number }) {
  return (
    <img
      src="/assets/logo.png"
      alt=""
      width={size}
      height={size}
      draggable={false}
      className={cn('select-none object-contain drop-shadow-sm', className)}
      style={{ width: size, height: size }}
    />
  );
}

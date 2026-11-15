import type { ReactNode } from 'react';
import { cn } from '../cn';

/**
 * Isolates user-provided strings (e.g. Persian names) so they never re-order surrounding
 * English text or punctuation (§3.5). `data-user-content` marks them for the digit audit.
 */
export function Bdi({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <bdi dir="auto" data-user-content="" className={cn('bdi', className)}>
      {children}
    </bdi>
  );
}

export function fullName(u: { firstName: string; lastName: string }): string {
  return `${u.firstName} ${u.lastName}`.trim();
}

/**
 * Wraps a user-provided string in Unicode FSI…PDI isolates for use inside plain-text sentences
 * (toasts, confirm dialogs) where a <bdi> element cannot be used.
 */
export function isolate(s: string): string {
  return `⁨${s}⁩`;
}

export function UserName({
  user,
  className,
}: {
  user: { firstName: string; lastName: string };
  className?: string;
}) {
  return <Bdi className={className}>{fullName(user)}</Bdi>;
}

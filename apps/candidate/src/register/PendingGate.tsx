import type { ReactNode } from 'react';
import { Navigate } from 'react-router-dom';
import { useMe } from '@imat/ui';

/** A candidate whose payment is not confirmed yet sees only the registration page. */
export function PendingGate({ children }: { children: ReactNode }) {
  const me = useMe();
  if (me.data?.user.status === 'PENDING_PAYMENT') return <Navigate to="/registration" replace />;
  return <>{children}</>;
}

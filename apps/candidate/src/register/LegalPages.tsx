import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { type PublicRegistrationDto } from '@imat/shared';
import { api, Spinner, t, useDocumentTitle } from '@imat/ui';
import { Brand } from '../layout/CandidateLayout';

/** Terms and privacy notice (texts are edited by the Super Admin; public, no sign-in). */
function Legal({ which }: { which: 'terms' | 'privacy' }) {
  useDocumentTitle(t(which === 'terms' ? 'reg.terms' : 'reg.privacy'), t('app.candidateDocTitle'));
  const q = useQuery({
    queryKey: ['public-registration'],
    queryFn: () => api<PublicRegistrationDto>('/public/registration'),
  });
  return (
    <div className="min-h-screen bg-surface-muted px-4 py-8">
      <div className="mx-auto max-w-2xl space-y-4">
        <div className="flex justify-center">
          <Brand />
        </div>
        <article className="card space-y-3 p-6" data-testid={`legal-${which}`}>
          <h1 className="text-xl font-semibold capitalize text-ink">
            {t(which === 'terms' ? 'reg.terms' : 'reg.privacy')}
          </h1>
          {q.isLoading ? (
            <Spinner />
          ) : (
            (q.data?.[which] ?? '').split(/\n{2,}/).map((p, i) => (
              <p key={i} className="whitespace-pre-line text-sm leading-relaxed text-ink">
                {p}
              </p>
            ))
          )}
        </article>
        <p className="text-center text-sm">
          <Link to="/register" className="text-brand-ink">
            {t('reg.backToForm')}
          </Link>
        </p>
      </div>
    </div>
  );
}
export const TermsPage = () => <Legal which="terms" />;
export const PrivacyPage = () => <Legal which="privacy" />;

import { Link, useLocation } from 'react-router-dom';
import { PotatoMascot } from './potato-mascot';
import { useEasterEggs } from '../easter-eggs/easter-eggs';

/** Logo lockup: mascot head + wordmark. Hover = potato sprint, 5 quick clicks = cap toss (candidate site only). */
export function ExamAbadLogo({
  href = '/',
  className = '',
  name = 'Exam Abad',
}: {
  href?: string;
  className?: string;
  name?: string;
}) {
  const { logoHandlers } = useEasterEggs();
  const loc = useLocation();
  return (
    <Link
      to={href}
      aria-label={`${name} — home`}
      data-testid="ea-logo"
      onPointerEnter={logoHandlers.onPointerEnter}
      onClick={(e) => {
        // stay on the page when already home so the 5-click egg can count
        if (loc.pathname === href) e.preventDefault();
        logoHandlers.onClick(e);
      }}
      className={`group inline-flex select-none items-center gap-2 no-underline ${className}`}
    >
      <PotatoMascot
        icon
        className="h-7 w-7 shrink-0 transition-transform duration-300 ease-out group-hover:-rotate-12 group-hover:scale-110 md:h-8 md:w-8"
      />
      <span className="whitespace-nowrap text-sm font-semibold tracking-[-0.02em] text-fg md:text-base">
        {name}
      </span>
    </Link>
  );
}

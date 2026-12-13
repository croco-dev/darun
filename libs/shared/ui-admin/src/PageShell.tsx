import { Link } from '@darun/utils-router';
import { ReactNode } from 'react';

type PageShellProps = {
  title: string;
  /** One line under the title naming what the page acts on, e.g. the target service. */
  description?: ReactNode;
  /** Identifies the target at a glance, e.g. the service logo beside its name. */
  leading?: ReactNode;
  rightSide?: ReactNode;
  children: ReactNode;
  onBack?: () => void;
  backHref?: string;
};

export function PageShell({ title, description, leading, rightSide, children, onBack, backHref }: PageShellProps) {
  const backIcon = (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      fill="none"
      viewBox="0 0 24 24"
      strokeWidth={2}
      stroke="currentColor"
      className="h-5 w-5 shrink-0"
    >
      <path strokeLinecap="round" strokeLinejoin="round" d="M10.5 19.5 3 12m0 0 7.5-7.5M3 12h18" />
    </svg>
  );

  const backButtonClasses =
    'inline-flex shrink-0 min-h-[36px] min-w-[36px] items-center justify-center rounded-lg p-2 text-muted-foreground hover:bg-muted hover:text-foreground transition motion-reduce:transform-none motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40';

  return (
    <div className="w-full p-5 sm:p-6 lg:px-8">
      <div className="mb-6 flex min-h-10.5 flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          {backHref ? (
            <Link href={backHref} className={backButtonClasses} aria-label="뒤로가기">
              {backIcon}
            </Link>
          ) : onBack ? (
            <button type="button" onClick={onBack} className={backButtonClasses} aria-label="뒤로가기">
              {backIcon}
            </button>
          ) : null}
          {leading}
          <div className="min-w-0">
            <h1 className="text-xl font-bold tracking-tight text-foreground break-words [word-break:keep-all]">
              {title}
            </h1>
            {description && (
              <p className="mt-0.5 text-sm text-muted-foreground break-words [word-break:keep-all]">{description}</p>
            )}
          </div>
        </div>
        {rightSide ? <div className="shrink-0 flex items-center gap-2">{rightSide}</div> : null}
      </div>
      {children}
    </div>
  );
}

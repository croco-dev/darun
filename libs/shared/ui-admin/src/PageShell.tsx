import { ArrowLeft, cn, focusRingClassName } from '@darun/ui';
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
  const backIcon = <ArrowLeft size={20} aria-hidden="true" className="shrink-0" />;

  const backButtonClasses = cn(
    'inline-flex size-10 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition hover:bg-muted hover:text-foreground motion-reduce:transition-none',
    focusRingClassName
  );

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

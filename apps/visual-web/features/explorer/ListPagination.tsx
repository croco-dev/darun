import { Button, ChevronLeft, ChevronRight } from '@darun/ui';
import { Link } from '@darun/utils-router';
import type { PageNavigation } from './pageTrail';

export function ListPagination({ previousHref, nextHref, page, previousIsFirst }: PageNavigation) {
  if (previousHref === null && nextHref === null) return null;
  return (
    <nav aria-label="결과 페이지" className="flex items-center justify-center gap-2 pt-2">
      {previousHref !== null ? (
        <Button
          as={Link}
          href={previousHref}
          variant="shadow"
          color="secondary"
          size="md"
          className="min-h-11 min-w-24"
        >
          <ChevronLeft size={16} aria-hidden="true" />
          <span className="whitespace-nowrap">{page === null && previousIsFirst ? '처음으로' : '이전'}</span>
        </Button>
      ) : (
        <span aria-hidden="true" className="min-w-24" />
      )}
      {page !== null && (
        <span
          aria-current="page"
          className="min-w-16 text-center text-sm font-semibold text-muted-foreground tabular-nums"
        >
          {page}페이지
        </span>
      )}
      {nextHref !== null ? (
        <Button as={Link} href={nextHref} variant="shadow" color="secondary" size="md" className="min-h-11 min-w-24">
          <span className="whitespace-nowrap">다음</span>
          <ChevronRight size={16} aria-hidden="true" />
        </Button>
      ) : (
        <span aria-hidden="true" className="min-w-24" />
      )}
    </nav>
  );
}

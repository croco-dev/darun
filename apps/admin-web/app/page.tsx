import { gql } from '@apollo/client';
import { Button, ChevronRight, ExternalLink } from '@darun/ui';
import { PageShell } from '@darun/ui-admin';
import { getClient } from '@darun/utils-apollo-client/server';
import { Link } from '@darun/utils-router';
import { DashboardRetryButton } from '../features/dashboard/DashboardRetryButton';
import { FailedJobsSummary } from '../features/dashboard/FailedJobsSummary';

const productsCountQuery = gql`
  query ProductsCountOnAdminDashboard {
    productsCount
  }
`;

async function getProductsCount(): Promise<number | null> {
  try {
    const { data } = await getClient({ static: true }).query<{
      productsCount: number;
    }>({
      query: productsCountQuery,
    });
    return data?.productsCount ?? null;
  } catch {
    return null;
  }
}

const shortcuts = [
  { href: '/products/new', label: '서비스 추가' },
  { href: '/companies/new', label: '기업 추가' },
  { href: '/magazines/create', label: '매거진 작성' },
  { href: '/visual-guides/new', label: '화면 자료집 작성' },
];

export default async function HomePage() {
  const productsCount = await getProductsCount();
  const infraEnv = process.env['NEXT_PUBLIC_INFRA_ENV'] || process.env['NODE_ENV'] || 'local';

  return (
    <PageShell title="대시보드">
      <div className="flex max-w-5xl flex-col gap-8">
        <section aria-label="빠른 작업" className="flex flex-wrap gap-2">
          {shortcuts.map(item => (
            <Button key={item.href} as={Link} href={item.href} variant="contained" color="secondary" size="sm">
              {item.label}
            </Button>
          ))}
        </section>

        <div className="grid gap-6 lg:grid-cols-2">
          <section aria-labelledby="catalog-heading" className="rounded-xl border border-border bg-background">
            <div className="border-b border-border px-5 py-4">
              <h2 id="catalog-heading" className="text-base font-semibold text-foreground">
                카탈로그
              </h2>
            </div>
            <div className="flex items-baseline justify-between gap-4 px-5 py-4">
              <span className="text-sm text-muted-foreground">등록된 서비스</span>
              <span className="text-2xl font-semibold tabular-nums text-foreground">
                {productsCount !== null ? productsCount.toLocaleString() : '—'}
              </span>
            </div>
            {productsCount === null && (
              <div role="status" className="flex items-center justify-between gap-3 px-5 pb-4 text-sm text-destructive">
                상품 수를 확인하지 못했습니다.
                <DashboardRetryButton />
              </div>
            )}
            <div className="border-t border-border px-5 py-3">
              <Link
                href="/products"
                className="inline-flex items-center gap-0.5 rounded-md text-sm font-medium text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
              >
                서비스 목록
                <ChevronRight size={16} aria-hidden="true" />
              </Link>
            </div>
          </section>

          <FailedJobsSummary />
        </div>

        <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground">
          <span>
            환경 <span className="font-mono text-foreground">{infraEnv}</span>
          </span>
          <a
            href="https://darun.io"
            target="_blank"
            rel="noreferrer noopener"
            className="inline-flex items-center gap-1 rounded-md hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
          >
            darun.io 열기
            <ExternalLink size={14} aria-hidden="true" />
          </a>
        </p>
      </div>
    </PageShell>
  );
}

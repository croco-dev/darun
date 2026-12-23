import { gql } from '@apollo/client';
import { Button, ChevronRight, ExternalLink, Plus } from '@darun/ui';
import { AdminPanel, AdminSectionHeader, PageShell } from '@darun/ui-admin';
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
  { href: '/companies/new', label: '회사 추가' },
  { href: '/magazines/create', label: '매거진 작성' },
  { href: '/visual-guides/new', label: '화면 자료집 작성' },
];

export default async function HomePage() {
  const productsCount = await getProductsCount();

  return (
    <PageShell
      title="대시보드"
      rightSide={
        <Button
          as="a"
          href="https://darun.io"
          target="_blank"
          rel="noreferrer noopener"
          variant="text"
          color="secondary"
          size="sm"
          className="inline-flex items-center gap-1.5"
        >
          <span>darun.io 열기</span>
          <ExternalLink size={14} aria-hidden="true" />
        </Button>
      }
    >
      <div className="flex max-w-5xl flex-col gap-6">
        <section aria-label="빠른 작업" className="flex flex-wrap gap-2">
          {shortcuts.map(item => (
            <Button
              key={item.href}
              as={Link}
              href={item.href}
              variant="contained"
              color="secondary"
              size="sm"
              className="inline-flex items-center gap-1.5"
            >
              <Plus size={14} aria-hidden="true" className="shrink-0" />
              {item.label}
            </Button>
          ))}
        </section>

        <div className="grid items-stretch gap-5 lg:grid-cols-2">
          <section aria-label="카탈로그" className="flex">
            <AdminPanel className="flex flex-1 flex-col">
              <AdminSectionHeader title="카탈로그" />
              <div className="flex flex-1 flex-col justify-center">
                <div className="flex items-baseline justify-between gap-4 px-5 py-5">
                  <span className="text-sm text-muted-foreground">등록된 서비스</span>
                  <span className="text-3xl font-bold tracking-tight tabular-nums text-foreground">
                    {productsCount !== null ? productsCount.toLocaleString() : '—'}
                  </span>
                </div>
                {productsCount === null && (
                  <div
                    role="status"
                    className="flex items-center justify-between gap-3 px-5 pb-4 text-sm text-destructive"
                  >
                    상품 수를 확인하지 못했습니다.
                    <DashboardRetryButton />
                  </div>
                )}
              </div>
              <div className="mt-auto flex flex-wrap items-center gap-x-5 gap-y-1 border-t border-border px-5 py-3">
                <Link
                  href="/products"
                  className="inline-flex min-h-10 items-center gap-0.5 rounded-md text-sm pointer-fine:min-h-0 font-medium text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
                >
                  서비스 목록
                  <ChevronRight size={16} aria-hidden="true" />
                </Link>
                <Link
                  href="/product-reviews"
                  className="inline-flex min-h-10 items-center gap-0.5 rounded-md text-sm pointer-fine:min-h-0 font-medium text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
                >
                  검토 목록
                  <ChevronRight size={16} aria-hidden="true" />
                </Link>
              </div>
            </AdminPanel>
          </section>

          <FailedJobsSummary />
        </div>
      </div>
    </PageShell>
  );
}

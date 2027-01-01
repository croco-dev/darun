import { DeleteAppButton } from '@/components/admin/DeleteAppButton';
import { MemoEditor } from '@/components/admin/MemoEditor';
import { UnsavedMemoGuard } from '@/components/admin/UnsavedMemoGuard';
import { AppIcon } from '@/components/AppIcon';
import { cardClassName } from '@/components/styles';
import { getHighResImage } from '@/utils/image';
import { createClient } from '@/utils/supabase/server';
import { getTierLabel, RANKED_TIERS } from '@/utils/tier';
import { Button, cn, ContentArea, focusRingClassName } from '@darun/ui';
import { Link } from '@darun/utils-router';
import { redirect } from 'next/navigation';
import { escapeSearchPattern, filterByTier, selectWithTierFilter } from '../apps/app-list';
import type { AppMemo } from './actions';
import {
  type AdminPageSearchParams,
  type AdminPageState,
  type AdminTierFilter,
  buildAdminPageHref,
  getAdminTierQuery,
  getAdminPageRange,
  getAdminPaginationMeta,
  normalizeAdminPageState,
} from './admin-page-state';
import { AdminSearchInput } from './AdminSearchInput';
import { AppStoreAddPanel } from './AppStoreAddPanel';
import { TierSelect } from './TierSelect';

interface AdminAppRecord {
  id: string;
  name: string;
  app_store_id: string;
  icon_url: string | null;
  tiers: {
    tier: number;
    assigned_at: string | null;
  } | null;
  // The schema cache can retain the previous to-many shape until it reloads.
  memos: AppMemo | AppMemo[] | null;
}

interface AdminPageProps {
  searchParams: Promise<AdminPageSearchParams>;
}

const TIER_FILTERS: ReadonlyArray<{ tier: AdminTierFilter; label: string }> = [
  { tier: null, label: getTierLabel(null) },
  { tier: 'all', label: '전체' },
  ...RANKED_TIERS.map(tier => ({ tier, label: getTierLabel(tier) })),
];

async function redirectIfPageOutOfRange(supabase: Awaited<ReturnType<typeof createClient>>, pageState: AdminPageState) {
  const tier = getAdminTierQuery(pageState.tier);
  let query = filterByTier(
    supabase.from('apps').select(selectWithTierFilter('id', tier), { count: 'exact', head: true }),
    tier
  );
  if (pageState.query) {
    query = query.regexIMatch('name', escapeSearchPattern(pageState.query));
  }
  const { count, error } = await query;
  if (error) throw new Error(error.message);
  if (count === null) return;

  const pagination = getAdminPaginationMeta(count, pageState.page, pageState.pageSize);
  if (pageState.page > pagination.totalPages) {
    redirect(
      buildAdminPageHref({
        query: pageState.query,
        page: pagination.totalPages,
        tier: pageState.tier,
        sort: pageState.sort,
      })
    );
  }
}

const filterLinkClassName = (isActive: boolean) =>
  cn(
    'inline-flex min-h-10 items-center rounded-lg px-3 text-sm transition-colors motion-reduce:transition-none',
    focusRingClassName,
    isActive ? 'bg-background font-semibold text-foreground shadow-2xs' : 'text-muted-foreground hover:text-foreground'
  );

export default async function AdminPage({ searchParams }: AdminPageProps) {
  const supabase = await createClient();
  const pageState = normalizeAdminPageState(await searchParams);
  const { from, to } = getAdminPageRange(pageState.page, pageState.pageSize);
  const tier = getAdminTierQuery(pageState.tier);

  let queryBuilder = filterByTier(
    supabase.from('apps').select(
      selectWithTierFilter(
        `
      id,
      name,
      app_store_id,
      icon_url,
      tiers (
        tier, assigned_at
      ),
      memos (
        content, updated_at
      )
    `,
        tier
      ),
      { count: 'exact' }
    ),
    tier
  );

  if (pageState.query) {
    queryBuilder = queryBuilder.regexIMatch('name', escapeSearchPattern(pageState.query));
  }
  if (pageState.sort === 'recent') {
    // Older rows may lack created_at; they go last so newly added apps open at the top.
    queryBuilder = queryBuilder.order('created_at', { ascending: false, nullsFirst: false });
  }

  const { data, count, error } = await queryBuilder
    .order('name', { ascending: true })
    .order('id', { ascending: true })
    .range(from, to)
    .overrideTypes<AdminAppRecord[], { merge: false }>();

  if (error) {
    if (error.code === 'PGRST103' && pageState.page > 1) {
      await redirectIfPageOutOfRange(supabase, pageState);
    }
    throw new Error(error.message);
  }

  const totalCount = count ?? 0;
  const pagination = getAdminPaginationMeta(totalCount, pageState.page, pageState.pageSize);

  if (pageState.page > pagination.totalPages) {
    redirect(
      buildAdminPageHref({
        query: pageState.query,
        page: pagination.totalPages,
        tier: pageState.tier,
        sort: pageState.sort,
      })
    );
  }

  const apps =
    data?.map(app => ({
      id: app.id,
      name: app.name,
      assignment: app.tiers,
      appStoreId: app.app_store_id,
      iconUrl: app.icon_url,
      tier: app.tiers?.tier ?? null,
      memo: (Array.isArray(app.memos) ? app.memos[0] : app.memos) ?? null,
    })) || [];

  const listState = { query: pageState.query, tier: pageState.tier, sort: pageState.sort };
  const previousPageHref = buildAdminPageHref({ ...listState, page: pagination.currentPage - 1 });
  const nextPageHref = buildAdminPageHref({ ...listState, page: pagination.currentPage + 1 });

  return (
    <ContentArea as="div" className="py-8 md:py-10">
      <UnsavedMemoGuard />
      <AppStoreAddPanel />

      <div className="space-y-4 pt-6 md:pt-8">
        <section aria-label="앱 검색" className={`${cardClassName} space-y-3 p-4 md:p-5`}>
          <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_auto] md:items-start">
            <AdminSearchInput pageState={pageState} />
            <div className="space-y-1 text-sm text-muted-foreground md:text-right">
              <p className="font-semibold text-foreground">총 {totalCount}개 앱</p>
              <p>
                {pagination.start === 0 ? '검색 결과 없음' : `${pagination.start}-${pagination.end} / ${totalCount}`}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <nav aria-label="티어 상태" className="inline-flex max-w-full flex-wrap rounded-xl bg-muted p-1">
              {TIER_FILTERS.map(filter => {
                const isActive = filter.tier === pageState.tier;
                return (
                  <Link
                    key={filter.label}
                    href={buildAdminPageHref({ query: pageState.query, tier: filter.tier, sort: pageState.sort })}
                    aria-current={isActive ? 'page' : undefined}
                    className={filterLinkClassName(isActive)}
                  >
                    {filter.label}
                  </Link>
                );
              })}
            </nav>
            <nav aria-label="정렬" className="inline-flex rounded-xl bg-muted p-1">
              {(['name', 'recent'] as const).map(sort => (
                <Link
                  key={sort}
                  href={buildAdminPageHref({ query: pageState.query, tier: pageState.tier, sort })}
                  aria-current={sort === pageState.sort ? 'page' : undefined}
                  className={filterLinkClassName(sort === pageState.sort)}
                >
                  {sort === 'name' ? '이름순' : '최근 추가순'}
                </Link>
              ))}
            </nav>
          </div>
        </section>

        <div className={`${cardClassName} overflow-hidden`}>
          <div className="overflow-x-auto">
            <table role="table" className="block min-w-full text-sm md:table">
              <thead className="hidden border-b border-border bg-muted text-left md:table-header-group">
                <tr>
                  <th scope="col" className="px-4 py-3 font-medium text-muted-foreground">
                    앱 이름
                  </th>
                  <th scope="col" className="px-4 py-3 font-medium text-muted-foreground">
                    티어
                  </th>
                  <th scope="col" className="px-4 py-3 font-medium text-muted-foreground">
                    메모
                  </th>
                  <th scope="col" className="px-4 py-3 font-medium text-muted-foreground">
                    <span className="sr-only">삭제</span>
                  </th>
                </tr>
              </thead>
              <tbody role="rowgroup" className="block md:table-row-group">
                {apps.map((app, index) => (
                  <tr
                    key={app.id}
                    role="row"
                    className={cn(
                      'grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-3 p-4 md:table-row md:p-0',
                      index !== apps.length - 1 && 'border-b border-border'
                    )}
                  >
                    <td role="cell" className="col-span-2 md:px-4 md:py-4 md:align-top">
                      <div className="flex items-start gap-3">
                        <AppIcon
                          src={app.iconUrl ? getHighResImage(app.iconUrl, 120) : null}
                          name={app.name}
                          size="sm"
                          lazy
                        />
                        <div className="min-w-0">
                          <Link
                            href={`/apps/${app.id}`}
                            className={`inline-flex min-h-10 items-center rounded-md font-semibold text-foreground underline-offset-4 hover:underline ${focusRingClassName}`}
                          >
                            {app.name.length > 60 ? `${app.name.substring(0, 60)}...` : app.name}
                          </Link>
                          <p className="text-xs text-muted-foreground">App Store ID {app.appStoreId}</p>
                        </div>
                      </div>
                    </td>
                    <td role="cell" className="md:px-4 md:py-4 md:align-top">
                      <TierSelect
                        appId={app.id}
                        appName={app.name}
                        assignment={app.assignment}
                        leavesListOnSave={pageState.tier !== 'all'}
                      />
                    </td>
                    <td role="cell" className="order-last col-span-2 md:min-w-[240px] md:px-4 md:py-4 md:align-top">
                      <MemoEditor appId={app.id} appName={app.name} memo={app.memo} />
                    </td>
                    <td role="cell" className="md:px-4 md:py-4 md:align-top">
                      <DeleteAppButton
                        appId={app.id}
                        appName={app.name}
                        snapshot={{
                          tier: app.tier,
                          assignedAt: app.assignment?.assigned_at ?? null,
                          memo: app.memo?.content ?? null,
                          updatedAt: app.memo?.updated_at ?? null,
                        }}
                      />
                    </td>
                  </tr>
                ))}
                {apps.length === 0 && (
                  <tr role="row" className="block md:table-row">
                    <td
                      role="cell"
                      colSpan={4}
                      className="block px-4 py-10 text-center text-sm text-muted-foreground md:table-cell"
                    >
                      {pageState.tier === null && !pageState.query
                        ? '검토 전인 앱이 없습니다.'
                        : '검색 조건에 맞는 앱이 없습니다.'}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        <nav aria-label="페이지" className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <p className="text-sm text-muted-foreground">
            페이지 {pagination.currentPage} / {pagination.totalPages}
          </p>
          <div className="flex items-center gap-2">
            <Button
              as={Link}
              href={previousPageHref}
              variant="contained"
              color="secondary"
              size="sm"
              className="min-h-10"
              disabled={!pagination.hasPreviousPage}
            >
              이전
            </Button>
            <Button
              as={Link}
              href={nextPageHref}
              variant="contained"
              color="secondary"
              size="sm"
              className="min-h-10"
              disabled={!pagination.hasNextPage}
            >
              다음
            </Button>
          </div>
        </nav>
      </div>
    </ContentArea>
  );
}

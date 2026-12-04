import { DeleteAppButton } from '@/components/admin/DeleteAppButton';
import { MemoEditor } from '@/components/admin/MemoEditor';
import { UnsavedMemoGuard } from '@/components/admin/UnsavedMemoGuard';
import { cardClassName } from '@/components/styles';
import { createClient } from '@/utils/supabase/server';
import { Button, ContentArea, focusRingClassName, PageHeading } from '@darun/ui';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import {
  type AdminPageSearchParams,
  type AdminPageState,
  buildAdminPageHref,
  escapeAdminSearchQuery,
  getAdminPageRange,
  getAdminPaginationMeta,
  normalizeAdminPageState,
} from './admin-page-state';
import { AdminSearchInput } from './AdminSearchInput';
import { AppStoreScrapeForm } from './AppStoreScrapeForm';
import { TierSelect } from './TierSelect';

interface AdminMemoRecord {
  content: string | null;
}

interface AdminAppRecord {
  id: string;
  name: string;
  tiers: {
    tier: number | null;
  } | null;
  // The schema cache can retain the previous to-many shape until it reloads.
  memos: AdminMemoRecord | AdminMemoRecord[] | null;
}

interface AdminPageProps {
  searchParams: Promise<AdminPageSearchParams>;
}

async function redirectIfPageOutOfRange(supabase: Awaited<ReturnType<typeof createClient>>, pageState: AdminPageState) {
  let query = supabase.from('apps').select('id', { count: 'exact', head: true });
  if (pageState.query) {
    query = query.ilike('name', `%${escapeAdminSearchQuery(pageState.query)}%`);
  }
  const { count, error } = await query;
  if (error) throw new Error(error.message);
  if (count === null) return;

  const pagination = getAdminPaginationMeta(count, pageState.page, pageState.pageSize);
  if (pageState.page > pagination.totalPages) {
    redirect(buildAdminPageHref({ query: pageState.query, page: pagination.totalPages }));
  }
}

export default async function AdminPage({ searchParams }: AdminPageProps) {
  const supabase = await createClient();
  const pageState = normalizeAdminPageState(await searchParams);
  const { from, to } = getAdminPageRange(pageState.page, pageState.pageSize);

  let queryBuilder = supabase.from('apps').select(
    `
      id,
      name,
      tiers (
        tier
      ),
      memos (
        content
      )
    `,
    { count: 'exact' }
  );

  if (pageState.query) {
    queryBuilder = queryBuilder.ilike('name', `%${escapeAdminSearchQuery(pageState.query)}%`);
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
      })
    );
  }

  const apps =
    data?.map(app => ({
      id: app.id,
      name: app.name,
      tier: app.tiers?.tier ?? 0,
      memo: (Array.isArray(app.memos) ? app.memos[0]?.content : app.memos?.content) ?? '',
    })) || [];

  const previousPageHref = buildAdminPageHref({
    query: pageState.query,
    page: pagination.currentPage - 1,
  });
  const nextPageHref = buildAdminPageHref({
    query: pageState.query,
    page: pagination.currentPage + 1,
  });

  return (
    <ContentArea as="div" className="py-8 md:py-10">
      <UnsavedMemoGuard />
      <section className="border-b border-border pb-6 md:pb-8">
        <PageHeading title="앱 관리" subtitle="티어, 메모, 삭제를 한 화면에서 관리합니다." />
      </section>

      <div className="space-y-4 pt-6 md:pt-8">
        <AppStoreScrapeForm />

        <section aria-label="앱 검색" className={`${cardClassName} space-y-3 p-4 md:p-5`}>
          <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_auto] md:items-start">
            <AdminSearchInput initialQuery={pageState.query} />
            <div className="space-y-1 text-sm text-muted-foreground md:text-right">
              <p className="font-semibold text-foreground">총 {totalCount}개 앱</p>
              <p>
                {pagination.start === 0 ? '검색 결과 없음' : `${pagination.start}-${pagination.end} / ${totalCount}`}
              </p>
            </div>
          </div>
          <p className="text-xs text-muted-foreground">앱 이름 기준 검색, 이름순 정렬</p>
        </section>

        <div className={`${cardClassName} overflow-hidden`}>
          <div className="overflow-x-auto">
            <table className="min-w-full text-sm">
              <thead className="border-b border-border bg-muted text-left">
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
              <tbody>
                {apps.map((app, index) => (
                  <tr key={app.id} className={index !== apps.length - 1 ? 'border-b border-border' : undefined}>
                    <td className="px-4 py-4 align-top">
                      <Link
                        href={`/apps/${app.id}`}
                        className={`inline-flex min-h-10 items-center rounded-md font-semibold text-foreground underline-offset-4 hover:underline ${focusRingClassName}`}
                      >
                        {app.name.length > 60 ? `${app.name.substring(0, 60)}...` : app.name}
                      </Link>
                    </td>
                    <td className="px-4 py-4 align-top">
                      <TierSelect appId={app.id} appName={app.name} initialTier={app.tier} />
                    </td>
                    <td className="min-w-[240px] px-4 py-4 align-top">
                      <MemoEditor appId={app.id} appName={app.name} initialContent={app.memo} />
                    </td>
                    <td className="px-4 py-4 align-top">
                      <DeleteAppButton appId={app.id} appName={app.name} />
                    </td>
                  </tr>
                ))}
                {apps.length === 0 && (
                  <tr>
                    <td colSpan={4} className="px-4 py-10 text-center text-sm text-muted-foreground">
                      검색 조건에 맞는 앱이 없습니다.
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

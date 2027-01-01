import { AppDetailLink } from '@/components/AppDetailLink';
import { AppIcon } from '@/components/AppIcon';
import { TierTransition } from '@/components/TierHistory';
import { supabase } from '@/lib/supabase';
import { getHighResImage } from '@/utils/image';
import { Button, ContentArea, EmptyState, PageHeading, focusRingClassName } from '@darun/ui';
import { Link } from '@darun/utils-router';
import type { Metadata } from 'next';
import { buildShareMetadata } from '../share-metadata';

interface ChangesPageProps {
  readonly searchParams: Promise<{ month?: string; before?: string }>;
}

function getCurrentMonth() {
  return new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 7);
}

/** A month that can be opened, or `null` when the address names none and the current month is shown. */
function parseMonth(value: unknown) {
  return typeof value === 'string' && /^20\d\d-(0[1-9]|1[012])$/.test(value) && value <= getCurrentMonth()
    ? value
    : null;
}

export async function generateMetadata({ searchParams }: ChangesPageProps): Promise<Metadata> {
  const month = parseMonth((await searchParams).month);
  const [year, number] = month?.split('-').map(Number) ?? [];
  const title = month ? `${year}년 ${number}월 티어 변경 내역` : '티어 변경 내역';
  const description = month
    ? `${year}년 ${number}월에 다른티어에서 티어가 바뀐 앱과 변경 이유를 확인하세요.`
    : '다른티어에서 티어가 바뀐 앱과 변경 이유를 월별로 확인하세요.';
  const path = month ? `/changes?month=${month}` : '/changes';
  return {
    title,
    description,
    alternates: { canonical: path },
    ...buildShareMetadata({ title: `${title} - 다른티어`, description, path }),
  };
}

type Change = {
  id: string;
  app_id: string;
  apps: { name: string; icon_url: string | null };
  changed_at: string;
  previous_tier: number;
  next_tier: number;
  reason: string;
};

const dateFormat = new Intl.DateTimeFormat('ko-KR', {
  timeZone: 'Asia/Seoul',
  dateStyle: 'medium',
  timeStyle: 'short',
});
const pageSize = 30;

function parseCursor(value: unknown) {
  if (typeof value !== 'string') return null;
  const [time, id, extra] = value.split('_');
  if (extra !== undefined || !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(id)) return null;
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/.test(time)) return null;
  return Number.isFinite(Date.parse(time)) ? { time, id } : null;
}

export default async function ChangesPage({ searchParams }: ChangesPageProps) {
  const params = await searchParams;
  const current = getCurrentMonth();
  const month = parseMonth(params.month) ?? current;
  const cursor = parseCursor(params.before);
  const [year, number] = month.split('-').map(Number);
  const adjacent = (delta: number) => new Date(Date.UTC(year, number - 1 + delta, 1)).toISOString().slice(0, 7);
  const next = adjacent(1);
  const query = supabase
    .from('tier_changes')
    .select('id,app_id,apps!inner(name,icon_url),changed_at,previous_tier,next_tier,reason')
    .gte('changed_at', month + '-01T00:00:00+09:00')
    .lt('changed_at', next + '-01T00:00:00+09:00')
    .order('changed_at', { ascending: false })
    .order('id', { ascending: false })
    .limit(pageSize + 1);
  if (cursor) {
    query.or(`changed_at.lt.${cursor.time},and(changed_at.eq.${cursor.time},id.lt.${cursor.id})`);
  }
  const { data, error } = await query.overrideTypes<Change[], { merge: false }>();
  if (error) throw new Error('티어 변경 내역을 불러오지 못했습니다.');
  const changes = data ?? [];
  const last = changes[pageSize - 1];
  const linkClass =
    'inline-flex min-h-10 items-center rounded-md text-sm font-medium hover:underline ' + focusRingClassName;

  return (
    <ContentArea as="div" className="py-8 md:py-10">
      <PageHeading
        size="sm"
        title="티어 변경 내역"
        subtitle="티어가 오르거나 내려간 앱을 달마다 모읍니다. 처음 받은 티어는 넣지 않습니다."
      />
      <nav aria-label="조회 월" className="mt-6 grid grid-cols-3 items-center border-y border-border py-3">
        <span>
          {month > '2000-01' && (
            <Link className={linkClass} href={'/changes?month=' + adjacent(-1)}>
              ← 이전 달
            </Link>
          )}
        </span>
        <h2 className="text-center font-semibold">
          {year}년 {number}월
        </h2>
        <span className="text-right">
          {month < current && (
            <Link className={linkClass} href={'/changes?month=' + next}>
              다음 달 →
            </Link>
          )}
        </span>
      </nav>
      {changes.length === 0 ? (
        <EmptyState
          titleAs="p"
          title={cursor ? `${number}월의 남은 변경 내역이 없습니다.` : `${number}월에 티어가 바뀐 앱이 없습니다.`}
          className="mt-6 rounded-2xl bg-muted"
          action={
            !cursor && (
              <Button as={Link} href="/" variant="shadow" color="secondary" size="sm" className="min-h-10">
                티어 랭킹 보기
              </Button>
            )
          }
        />
      ) : (
        <ul className="divide-y divide-border">
          {changes.slice(0, pageSize).map(change => (
            <li key={change.id}>
              <AppDetailLink
                appId={change.app_id}
                className={'flex gap-3 rounded-md py-5 hover:bg-muted/40 ' + focusRingClassName}
              >
                <AppIcon
                  src={change.apps.icon_url ? getHighResImage(change.apps.icon_url, 120) : null}
                  name={change.apps.name}
                  size="sm"
                  lazy
                />
                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="font-semibold wrap-anywhere">{change.apps.name}</h3>
                    <TierTransition previous={change.previous_tier} next={change.next_tier} />
                  </div>
                  <p className="whitespace-pre-wrap text-sm wrap-anywhere">{change.reason}</p>
                  <time dateTime={change.changed_at} className="block text-xs text-muted-foreground">
                    {dateFormat.format(new Date(change.changed_at))}
                  </time>
                </div>
              </AppDetailLink>
            </li>
          ))}
        </ul>
      )}
      <nav aria-label="변경 내역 페이지" className="flex justify-between">
        {cursor && (
          <Link className={linkClass} href={`/changes?month=${month}`}>
            이달 첫 페이지
          </Link>
        )}
        {changes.length > pageSize && (
          <Link
            className={linkClass + ' ml-auto'}
            href={`/changes?month=${month}&before=${encodeURIComponent(last.changed_at)}_${last.id}`}
          >
            다음 페이지
          </Link>
        )}
      </nav>
    </ContentArea>
  );
}

import { supabase } from '@/lib/supabase';
import { getTierLabel } from '@/utils/tier';
import { ContentArea, EmptyState, PageHeading, focusRingClassName } from '@darun/ui';
import { Link } from '@darun/utils-router';

type Change = {
  id: string;
  app_id: string;
  apps: { name: string };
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

export default async function ChangesPage({
  searchParams,
}: {
  readonly searchParams: Promise<{ month?: string; before?: string }>;
}) {
  const params = await searchParams;
  const current = new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 7);
  const month =
    typeof params.month === 'string' && /^20\d\d-(0[1-9]|1[012])$/.test(params.month) && params.month <= current
      ? params.month
      : current;
  const cursor = parseCursor(params.before);
  const [year, number] = month.split('-').map(Number);
  const adjacent = (delta: number) => new Date(Date.UTC(year, number - 1 + delta, 1)).toISOString().slice(0, 7);
  const next = adjacent(1);
  const query = supabase
    .from('tier_changes')
    .select('id,app_id,apps!inner(name),changed_at,previous_tier,next_tier,reason')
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
  const linkClass = 'rounded-md py-2 text-sm font-medium hover:underline ' + focusRingClassName;

  return (
    <ContentArea as="div" className="py-8 md:py-10">
      <PageHeading
        title="티어 변경 내역"
        subtitle="처음 티어를 정한 앱은 제외하고, 변경 이유와 시각을 한국 시간 기준으로 보여 드려요."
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
        <EmptyState size="inline" title="이 기간에 표시할 변경 내역이 없습니다." />
      ) : (
        <ul className="divide-y divide-border">
          {changes.slice(0, pageSize).map(change => (
            <li key={change.id}>
              <Link
                href={'/apps/' + change.app_id}
                className={'block space-y-2 rounded-md py-5 hover:bg-muted/40 ' + focusRingClassName}
              >
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h3 className="font-semibold wrap-anywhere">{change.apps.name}</h3>
                  <span className="text-sm font-medium">
                    {getTierLabel(change.previous_tier)} → {getTierLabel(change.next_tier)}
                  </span>
                </div>
                <p className="text-sm wrap-anywhere">{change.reason}</p>
                <time dateTime={change.changed_at} className="block text-xs text-muted-foreground">
                  {dateFormat.format(new Date(change.changed_at))}
                </time>
              </Link>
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

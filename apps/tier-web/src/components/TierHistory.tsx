import { supabase } from '@/lib/supabase';
import { isTierRaised } from '@/utils/tier';
import { RetryButton } from './RetryButton';
import { TierBadge } from './TierBadge';

type TierChange = { id: string; changed_at: string; previous_tier: number; next_tier: number; reason: string };

const MAX_CHANGES = 5;
const dateFormat = new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', dateStyle: 'medium' });

/** The latest changes of one app and why they were made; an app that kept its first tier shows nothing. */
export async function TierHistory({ appId }: { appId: string }) {
  const { data, error } = await supabase
    .from('tier_changes')
    .select('id,changed_at,previous_tier,next_tier,reason')
    .eq('app_id', appId)
    .order('changed_at', { ascending: false })
    .order('id', { ascending: false })
    .limit(MAX_CHANGES)
    .overrideTypes<TierChange[], { merge: false }>();

  if (error) console.error('Error fetching tier changes:', error);
  if (!error && !data?.length) return null;

  return (
    <section aria-labelledby="tier-history-heading" className="mt-6 max-w-2xl border-t border-border pt-5">
      <h2 id="tier-history-heading" className="text-base font-semibold text-foreground">
        티어 변경
      </h2>
      {error ? (
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <p role="alert" className="text-sm text-destructive">
            변경 내역을 불러오지 못했습니다.
          </p>
          <RetryButton />
        </div>
      ) : (
        <ol className="divide-y divide-border">
          {data.map(change => (
            <li key={change.id} className="space-y-1.5 py-4">
              <div className="flex flex-wrap items-center gap-2">
                <TierTransition previous={change.previous_tier} next={change.next_tier} />
                <time dateTime={change.changed_at} className="text-xs text-muted-foreground">
                  {dateFormat.format(new Date(change.changed_at))}
                </time>
              </div>
              <p className="text-sm text-foreground wrap-anywhere">{change.reason}</p>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

export function TierTransition({ previous, next }: { previous: number; next: number }) {
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5 text-sm">
      <span className="mr-0.5 font-semibold text-foreground">{isTierRaised(previous, next) ? '오름' : '내림'}</span>
      <TierBadge tier={previous} />
      <span aria-hidden="true" className="text-muted-foreground">
        →
      </span>
      <span className="sr-only">에서</span>
      <TierBadge tier={next} />
    </span>
  );
}

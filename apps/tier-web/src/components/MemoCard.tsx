import { createClient } from '@/utils/supabase/server';

interface MemoCardProps {
  appId: string;
}

/** The reviewer's note, shown right under the tier it explains. */
export async function MemoCard({ appId }: MemoCardProps) {
  const supabase = await createClient();

  const { data: memo, error } = await supabase.from('memos').select('content').eq('app_id', appId).maybeSingle();

  if (!error && !memo?.content) {
    return null;
  }

  return (
    <section aria-labelledby="tier-memo-heading" className="mt-2 max-w-2xl rounded-xl bg-muted px-4 py-3">
      <h2 id="tier-memo-heading" className="text-xs font-semibold text-muted-foreground">
        티어 메모
      </h2>
      {error ? (
        <p role="alert" className="mt-1 text-sm text-destructive">
          메모를 불러오지 못했습니다.
        </p>
      ) : (
        <p className="mt-1 whitespace-pre-wrap text-sm leading-6 text-foreground">{memo?.content}</p>
      )}
    </section>
  );
}

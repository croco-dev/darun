import { createClient } from '@/utils/supabase/server';
import { cardClassName } from './styles';

interface MemoCardProps {
  appId: string;
}

export async function MemoCard({ appId }: MemoCardProps) {
  const supabase = await createClient();

  const { data: memo, error } = await supabase.from('memos').select('content').eq('app_id', appId).maybeSingle();

  if (!error && !memo?.content) {
    return null;
  }

  return (
    <section aria-labelledby="tier-memo-heading" className={`${cardClassName} space-y-2 p-5 md:p-6`}>
      <h2 id="tier-memo-heading" className="text-base font-semibold text-foreground">
        티어 메모
      </h2>
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          메모를 불러오지 못했습니다.
        </p>
      ) : (
        <p className="whitespace-pre-wrap text-sm leading-6 text-muted-foreground">{memo?.content}</p>
      )}
    </section>
  );
}

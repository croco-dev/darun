import { createClient } from '@/utils/supabase/server';
import { MemoRetry } from './MemoRetry';
import { MemoSection, MemoText } from './MemoSection';

interface MemoCardProps {
  appId: string;
}

/** The reviewer's note, shown right under the tier it explains. */
export async function MemoCard({ appId }: MemoCardProps) {
  const supabase = await createClient();

  const { data: memo, error } = await supabase.from('memos').select('content').eq('app_id', appId).maybeSingle();

  if (error) return <MemoRetry appId={appId} />;
  if (!memo?.content) return null;

  return (
    <MemoSection>
      <MemoText content={memo.content} />
    </MemoSection>
  );
}

'use client';

import { createClient } from '@/utils/supabase/client';
import { Button, EmptyState } from '@darun/ui';
import { useState } from 'react';
import { MemoSection, MemoText } from './MemoSection';

type MemoState = { status: 'failed' | 'loading' } | { status: 'loaded'; content: string | null };

/** Re-reads only the memo, because refreshing the page would also read the app again. */
export function MemoRetry({ appId }: { appId: string }) {
  const [memo, setMemo] = useState<MemoState>({ status: 'failed' });

  const reload = async () => {
    setMemo({ status: 'loading' });
    try {
      const { data, error } = await createClient()
        .from('memos')
        .select('content')
        .eq('app_id', appId)
        .maybeSingle<{ content: string | null }>();
      if (error) throw error;
      setMemo({ status: 'loaded', content: data?.content ?? null });
    } catch (error) {
      console.error('Failed to reload memo:', error);
      setMemo({ status: 'failed' });
    }
  };

  if (memo.status === 'loaded') {
    return memo.content ? (
      <MemoSection>
        <MemoText content={memo.content} />
      </MemoSection>
    ) : null;
  }

  return (
    <MemoSection>
      <EmptyState
        tone="error"
        className="mt-1 border-0 p-0 sm:px-0"
        // Emptied while loading so that another failure is announced again.
        title={memo.status === 'failed' && '메모를 불러오지 못했습니다.'}
        action={
          <Button
            type="button"
            variant="contained"
            color="secondary"
            size="sm"
            className="min-h-10"
            disabled={memo.status === 'loading'}
            onClick={() => void reload()}
          >
            {memo.status === 'loading' ? '불러오는 중…' : '다시 시도'}
          </Button>
        }
      />
    </MemoSection>
  );
}

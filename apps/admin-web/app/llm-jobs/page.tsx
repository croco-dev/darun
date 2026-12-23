import { AdminLoadingState, PageShell } from '@darun/ui-admin';
import { Suspense } from 'react';
import { LlmJobListSection } from '../../features/llm-jobs';

export const metadata = {
  title: 'LLM 작업 | 다른 관리자',
};

export default function LlmJobsPage() {
  return (
    <PageShell title="LLM 작업">
      <Suspense fallback={<AdminLoadingState />}>
        <LlmJobListSection />
      </Suspense>
    </PageShell>
  );
}

import { AdminLoadingState, PageShell } from '@darun/ui-admin';
import { Suspense } from 'react';
import { LlmSettingFormSection } from '../../../features/settings/LlmSettingFormSection';

export const metadata = { title: 'LLM 설정 | 다른 관리자' };

export default function LlmSettingPage() {
  return (
    <PageShell title="LLM 설정">
      <Suspense fallback={<AdminLoadingState />}>
        <LlmSettingFormSection />
      </Suspense>
    </PageShell>
  );
}

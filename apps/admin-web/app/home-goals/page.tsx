import { PageShell } from '@darun/ui-admin';
import { HomeGoalEditor } from '../../features/home-goals/HomeGoalEditor';

export const metadata = { title: '홈 목적별 자료 | 다른 관리자' };

export default function AdminHomeGoalsPage() {
  return (
    <PageShell
      title="홈 목적별 자료"
      description="홈에서 목적을 선택한 독자에게 보여 줄 자료와 추천 이유를 관리합니다."
    >
      <HomeGoalEditor />
    </PageShell>
  );
}

'use client';

import { RouteErrorScreen } from '@/components/RouteErrorScreen';

export default function AdminError({ retry }: { retry: () => void }) {
  return <RouteErrorScreen title="관리자 화면을 불러오지 못했습니다" retry={retry} />;
}

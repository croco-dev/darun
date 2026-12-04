'use client';

import { RouteErrorScreen } from '@/components/RouteErrorScreen';

export default function AppDetailError({ retry }: { retry: () => void }) {
  return <RouteErrorScreen title="앱 정보를 불러오지 못했습니다" retry={retry} />;
}

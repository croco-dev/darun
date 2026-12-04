'use client';

import { RouteErrorScreen } from '@/components/RouteErrorScreen';

export default function AppsError({ retry }: { retry: () => void }) {
  return <RouteErrorScreen title="앱 목록을 불러오지 못했습니다" retry={retry} />;
}

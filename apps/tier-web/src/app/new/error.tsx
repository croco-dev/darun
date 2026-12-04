'use client';

import { RouteErrorScreen } from '@/components/RouteErrorScreen';

export default function NewArrivalsError({ retry }: { retry: () => void }) {
  return <RouteErrorScreen title="최근 추가된 앱을 불러오지 못했습니다" retry={retry} />;
}

'use client';

import { RouteErrorScreen } from '@/components/RouteErrorScreen';

export default function NewArrivalsError({ retry }: { retry: () => void }) {
  return <RouteErrorScreen title="새로운 앱을 불러오지 못했습니다" retry={retry} />;
}

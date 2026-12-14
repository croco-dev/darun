'use client';

import { useTranslations } from 'next-intl';
import { RouteErrorView } from './RouteErrorView';

export default function ErrorPage({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  const t = useTranslations('ErrorPage');
  return <RouteErrorView error={error} retry={retry} title={t('title')} description={t('description')} />;
}

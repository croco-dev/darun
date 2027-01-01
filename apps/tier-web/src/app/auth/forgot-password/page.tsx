import { getSafeRedirectPath } from '@/utils/auth-redirect';
import type { Metadata } from 'next';
import { ForgotPasswordForm } from './ForgotPasswordForm';

export const metadata: Metadata = {
  title: '비밀번호 재설정',
  robots: { index: false },
};

export default async function ForgotPasswordPage({ searchParams }: PageProps<'/auth/forgot-password'>) {
  const { next } = await searchParams;
  return <ForgotPasswordForm next={getSafeRedirectPath(Array.isArray(next) ? next[0] : next)} />;
}

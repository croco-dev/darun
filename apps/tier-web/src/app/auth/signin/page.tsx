import { getSafeRedirectPath } from '@/utils/auth-redirect';
import type { Metadata } from 'next';
import { SignInForm } from './SignInForm';

export const metadata: Metadata = {
  title: '로그인',
  robots: { index: false },
};

export default async function SignInPage({ searchParams }: PageProps<'/auth/signin'>) {
  const { next } = await searchParams;
  return <SignInForm next={getSafeRedirectPath(Array.isArray(next) ? next[0] : next)} />;
}

'use client';

import { login } from '@/app/login/actions';
import { AuthFormShell } from '@/components/AuthFormShell';
import { inputClassName, labelClassName, textLinkClassName } from '@/components/styles';
import { Button } from '@darun/ui';
import { Link } from '@darun/utils-router';
import { useActionState, useState } from 'react';

const initialState = {
  error: '',
};

export default function SignInPage() {
  const [email, setEmail] = useState('');
  const [state, formAction, isPending] = useActionState(login, initialState);

  return (
    <AuthFormShell
      title="로그인"
      subtitle="가입한 이메일과 비밀번호로 로그인하세요. 이메일 인증이 필요한 계정은 받은 인증 링크를 먼저 열어 주세요."
      footer={
        <>
          계정이 없으신가요?{' '}
          <Link href="/auth/signup" className={textLinkClassName}>
            회원가입
          </Link>
        </>
      }
    >
      <form action={formAction} className="space-y-4">
        <div className="space-y-2">
          <label htmlFor="email" className={labelClassName}>
            이메일
          </label>
          <input
            id="email"
            name="email"
            type="email"
            autoComplete="email"
            value={email}
            onChange={event => setEmail(event.target.value)}
            required
            className={inputClassName}
          />
        </div>
        <div className="space-y-2">
          <label htmlFor="password" className={labelClassName}>
            비밀번호
          </label>
          <input
            id="password"
            name="password"
            type="password"
            autoComplete="current-password"
            required
            className={inputClassName}
          />
        </div>
        {state?.error && (
          <div
            role="alert"
            className="rounded-xl border border-destructive-border bg-destructive-subtle px-3 py-2.5 text-sm text-destructive"
          >
            {state.error}
          </div>
        )}
        <Button type="submit" size="lg" className="w-full" disabled={isPending}>
          {isPending ? '로그인 중…' : '로그인'}
        </Button>
      </form>
    </AuthFormShell>
  );
}

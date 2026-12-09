'use client';

import { signup } from '@/app/login/actions';
import { AuthFormShell } from '@/components/AuthFormShell';
import { inputClassName, labelClassName, textLinkClassName } from '@/components/styles';
import { Button } from '@darun/ui';
import { Link } from '@darun/utils-router';
import { useActionState, useState } from 'react';

const initialState = {
  error: '',
  message: '',
};

export default function SignUpPage() {
  const [email, setEmail] = useState('');
  const [state, formAction, isPending] = useActionState(signup, initialState);

  return (
    <AuthFormShell
      title="회원가입"
      subtitle="이메일과 비밀번호로 계정을 만듭니다. 가입 후 받은 이메일의 인증 링크를 열어 주세요."
      footer={
        <>
          이미 계정이 있으신가요?{' '}
          <Link href="/auth/signin" className={textLinkClassName}>
            로그인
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
            autoComplete="new-password"
            required
            minLength={6}
            aria-describedby="password-hint"
            className={inputClassName}
          />
          <p id="password-hint" className="text-xs text-muted-foreground">
            6자 이상 입력하세요.
          </p>
        </div>
        {state?.error && (
          <div
            role="alert"
            className="rounded-xl border border-destructive-border bg-destructive-subtle px-3 py-2.5 text-sm text-destructive"
          >
            {state.error}
          </div>
        )}
        {state?.message && (
          <div
            role="status"
            className="rounded-xl border border-success-border bg-success-subtle px-3 py-2.5 text-sm text-success"
          >
            {state.message}
          </div>
        )}
        <Button type="submit" size="lg" className="w-full" disabled={isPending}>
          {isPending ? '가입 중…' : '회원가입'}
        </Button>
      </form>
    </AuthFormShell>
  );
}

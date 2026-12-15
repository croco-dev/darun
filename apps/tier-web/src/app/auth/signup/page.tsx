'use client';

import { signup } from '@/app/login/actions';
import { AuthFormShell } from '@/components/AuthFormShell';
import { Notice } from '@/components/Notice';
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
        {state?.error && <Notice tone="error">{state.error}</Notice>}
        {state?.message && <Notice tone="success">{state.message}</Notice>}
        <Button type="submit" size="lg" className="w-full" disabled={isPending}>
          {isPending ? '가입 중…' : '회원가입'}
        </Button>
      </form>
    </AuthFormShell>
  );
}

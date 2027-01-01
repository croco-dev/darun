'use client';

import { login } from '@/app/login/actions';
import { AuthFormShell } from '@/components/AuthFormShell';
import { Notice } from '@/components/Notice';
import { inputClassName, labelClassName, textLinkClassName } from '@/components/styles';
import { buildForgotPasswordHref } from '@/utils/auth-redirect';
import { Button } from '@darun/ui';
import { Link } from '@darun/utils-router';
import { useActionState, useState } from 'react';

const initialState = {
  error: '',
};

export function SignInForm({ next }: { next: string }) {
  const [email, setEmail] = useState('');
  const [state, formAction, isPending] = useActionState(login, initialState);

  return (
    <AuthFormShell
      title="로그인"
      footer={
        <Link href={buildForgotPasswordHref(next)} className={textLinkClassName}>
          비밀번호를 잊으셨나요?
        </Link>
      }
    >
      <form action={formAction} className="space-y-4">
        <input type="hidden" name="next" value={next} />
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
        {state?.error && <Notice tone="error">{state.error}</Notice>}
        <Button type="submit" size="lg" className="w-full" disabled={isPending}>
          {isPending ? '로그인 중…' : '로그인'}
        </Button>
      </form>
    </AuthFormShell>
  );
}

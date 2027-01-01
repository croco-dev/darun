'use client';

import { requestPasswordReset } from '@/app/login/actions';
import { AuthFormShell } from '@/components/AuthFormShell';
import { Notice } from '@/components/Notice';
import { inputClassName, labelClassName, textLinkClassName } from '@/components/styles';
import { buildSignInHref } from '@/utils/auth-redirect';
import { Button } from '@darun/ui';
import { Link } from '@darun/utils-router';
import { useActionState, useState } from 'react';

const initialState = {
  error: '',
  message: '',
};

export function ForgotPasswordForm({ next }: { next: string }) {
  const [email, setEmail] = useState('');
  const [state, formAction, isPending] = useActionState(requestPasswordReset, initialState);

  return (
    <AuthFormShell
      title="비밀번호 재설정"
      footer={
        <Link href={buildSignInHref(next)} className={textLinkClassName}>
          로그인으로 돌아가기
        </Link>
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
        {state?.error && <Notice tone="error">{state.error}</Notice>}
        {state?.message && <Notice tone="success">{state.message}</Notice>}
        <Button type="submit" size="lg" className="w-full" disabled={isPending}>
          {isPending ? '보내는 중…' : '재설정 링크 받기'}
        </Button>
      </form>
    </AuthFormShell>
  );
}

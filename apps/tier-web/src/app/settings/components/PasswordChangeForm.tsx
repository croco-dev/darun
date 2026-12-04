'use client';

import { cardClassName, inputClassName, labelClassName } from '@/components/styles';
import { AlertCircle, Button, CheckCircle2 } from '@darun/ui';
import { useActionState } from 'react';
import { useFormStatus } from 'react-dom';
import { updatePassword } from '../actions';

const initialState = {
  message: '',
  error: '',
  success: false,
};

function SubmitButton() {
  const { pending } = useFormStatus();

  return (
    <Button type="submit" className="min-h-10" disabled={pending}>
      {pending ? '변경 중…' : '비밀번호 변경'}
    </Button>
  );
}

export function PasswordChangeForm() {
  const [state, formAction] = useActionState(updatePassword, initialState);

  return (
    <section aria-labelledby="password-change-heading" className={`${cardClassName} p-5 md:p-6`}>
      <h2 id="password-change-heading" className="text-lg font-bold text-foreground">
        비밀번호 변경
      </h2>
      <p className="mt-1 text-sm text-muted-foreground">새 비밀번호를 두 번 입력해 주세요.</p>
      <form action={formAction} className="mt-5 space-y-4">
        {state?.success && (
          <div
            role="status"
            className="flex items-start gap-2 rounded-xl border border-success-border bg-success-subtle px-3 py-2.5 text-sm text-success"
          >
            <CheckCircle2 className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            <p>{state.message}</p>
          </div>
        )}
        {state?.error && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-xl border border-destructive-border bg-destructive-subtle px-3 py-2.5 text-sm text-destructive"
          >
            <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            <p>{state.error}</p>
          </div>
        )}
        <div className="space-y-2">
          <label htmlFor="password" className={labelClassName}>
            새 비밀번호
          </label>
          <input
            id="password"
            name="password"
            type="password"
            required
            minLength={6}
            placeholder="6자 이상 입력"
            autoComplete="new-password"
            className={inputClassName}
          />
        </div>
        <div className="space-y-2">
          <label htmlFor="confirmPassword" className={labelClassName}>
            새 비밀번호 확인
          </label>
          <input
            id="confirmPassword"
            name="confirmPassword"
            type="password"
            required
            minLength={6}
            placeholder="비밀번호를 다시 입력하세요"
            autoComplete="new-password"
            className={inputClassName}
          />
        </div>
        <SubmitButton />
      </form>
    </section>
  );
}

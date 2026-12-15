import { AlertCircle, CheckCircle2, cn } from '@darun/ui';
import type { ReactNode } from 'react';

const tones = {
  error: {
    role: 'alert',
    icon: AlertCircle,
    className: 'border-destructive-border bg-destructive-subtle text-destructive',
  },
  success: { role: 'status', icon: CheckCircle2, className: 'border-success-border bg-success-subtle text-success' },
} as const;

interface NoticeProps {
  tone: keyof typeof tones;
  children: ReactNode;
  className?: string;
}

/** A form's error or success message: errors interrupt as an alert, successes are announced politely. */
export function Notice({ tone, children, className }: NoticeProps) {
  const { role, icon: Icon, className: toneClassName } = tones[tone];
  return (
    <div
      role={role}
      className={cn('flex items-start gap-2 rounded-xl border px-3 py-2.5 text-sm', toneClassName, className)}
    >
      <Icon className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      <p>{children}</p>
    </div>
  );
}

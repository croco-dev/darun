import { cn } from '../lib/utils';

const toneClassNames = {
  light: 'from-surface-100 via-surface-200 to-surface-100',
  dark: 'from-white/10 via-white/20 to-white/10',
} as const;

export type SkeletonProps = {
  className?: string;
  tone?: keyof typeof toneClassNames;
};

export function Skeleton({ className, tone = 'light' }: SkeletonProps) {
  return (
    <div
      aria-hidden="true"
      className={cn('animate-pulse bg-gradient-to-r motion-reduce:animate-none', toneClassNames[tone], className)}
    />
  );
}

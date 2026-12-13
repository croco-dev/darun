import { cn } from '@darun/ui';
import { HTMLAttributes, ReactNode } from 'react';

type AdminPanelProps = HTMLAttributes<HTMLDivElement> & { children: ReactNode };

export function AdminPanel({ children, className, ...props }: AdminPanelProps) {
  return (
    <div className={cn('rounded-card border border-border bg-background shadow-card', className)} {...props}>
      {children}
    </div>
  );
}

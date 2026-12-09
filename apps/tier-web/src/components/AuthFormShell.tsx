import { cardClassName } from '@/components/styles';
import { ContentArea, PageHeading } from '@darun/ui';
import type { ReactNode } from 'react';

interface AuthFormShellProps {
  title: string;
  subtitle: string;
  children: ReactNode;
  footer: ReactNode;
}

export function AuthFormShell({ title, subtitle, children, footer }: AuthFormShellProps) {
  return (
    <ContentArea as="div" className="flex min-h-[calc(100dvh-8rem)] items-center justify-center py-8 md:py-10">
      <div className="w-full max-w-[420px] space-y-6">
        <PageHeading title={title} subtitle={subtitle} align="center" size="sm" />
        <div className={`${cardClassName} p-5 sm:p-6`}>
          {children}
          <p className="mt-5 text-sm text-muted-foreground">{footer}</p>
        </div>
      </div>
    </ContentArea>
  );
}

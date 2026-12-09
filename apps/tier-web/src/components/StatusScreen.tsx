import { ContentArea } from '@darun/ui';
import type { ReactNode } from 'react';

interface StatusScreenProps {
  title: string;
  description: ReactNode;
  children?: ReactNode;
  role?: 'alert' | 'status';
}

export function StatusScreen({ title, description, children, role }: StatusScreenProps) {
  return (
    <ContentArea
      as="div"
      role={role}
      className="flex min-h-[60vh] flex-col items-center justify-center gap-3 py-12 text-center"
    >
      <h1 className="break-words text-2xl font-extrabold tracking-tight text-foreground [word-break:keep-all]">
        {title}
      </h1>
      <div className="max-w-md text-sm leading-6 text-muted-foreground [word-break:keep-all]">{description}</div>
      {children && <div className="mt-3 flex flex-col items-center gap-2">{children}</div>}
    </ContentArea>
  );
}

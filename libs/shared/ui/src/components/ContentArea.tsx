import { ElementType, HTMLAttributes, ReactNode } from 'react';

import { cn } from '../lib/utils';

/** Spacing every service page uses between the header, its sections, and the footer. */
export const pageFrameClassName = 'flex flex-col gap-6 pt-5 pb-12 sm:pt-6 sm:pb-16 md:gap-8 md:pt-8 md:pb-20';

export type ContentAreaProps = HTMLAttributes<HTMLElement> & {
  children: ReactNode;
  as?: ElementType;
};

export function ContentArea({ as, children, className, ...props }: ContentAreaProps) {
  const Component = as ?? 'section';

  return (
    <Component className={cn('mx-auto box-border w-full max-w-[1120px] px-4 sm:px-6 lg:px-8', className)} {...props}>
      {children}
    </Component>
  );
}

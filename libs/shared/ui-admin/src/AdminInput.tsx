import { cn } from '@darun/ui';
import { InputHTMLAttributes, TextareaHTMLAttributes, forwardRef, useId } from 'react';
import { adminInputBaseClasses } from './lib/inputBase';

export interface AdminInputProps extends InputHTMLAttributes<HTMLInputElement> {
  /** Fixed text shown before the value, e.g. the public path the value is appended to. */
  leadingText?: string;
}

export const AdminInput = forwardRef<HTMLInputElement, AdminInputProps>(
  ({ id, className, leadingText, ...props }, ref) => {
    const generatedId = useId();
    const inputId = id ?? generatedId;
    const input = (
      <input
        ref={ref}
        id={inputId}
        className={cn(
          `${adminInputBaseClasses} placeholder:text-muted-foreground`,
          leadingText && 'min-w-48 flex-1',
          className
        )}
        {...props}
      />
    );
    if (!leadingText) return input;
    // The field drops below a long fixed path instead of shrinking to an unusable width.
    return (
      <div className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-1">
        <span className="shrink-0 font-mono text-sm text-muted-foreground">{leadingText}</span>
        {input}
      </div>
    );
  }
);
AdminInput.displayName = 'AdminInput';

export interface AdminTextareaProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {}

export const AdminTextarea = forwardRef<HTMLTextAreaElement, AdminTextareaProps>(({ id, className, ...props }, ref) => {
  const generatedId = useId();
  const textareaId = id ?? generatedId;

  return (
    <textarea
      ref={ref}
      id={textareaId}
      className={cn(`${adminInputBaseClasses} placeholder:text-muted-foreground`, className)}
      {...props}
    />
  );
});
AdminTextarea.displayName = 'AdminTextarea';

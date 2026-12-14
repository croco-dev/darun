import { cn } from '@darun/ui';
import { InputHTMLAttributes, forwardRef, useId } from 'react';

export interface AdminCheckboxProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> {
  label?: string;
}

export const AdminCheckbox = forwardRef<HTMLInputElement, AdminCheckboxProps>(
  ({ className, label, id, ...props }, ref) => {
    const generatedId = useId();
    const inputId = id ?? generatedId;

    // The whole 40px row is the label so a touch anywhere on it toggles the box, not only the 16px input.
    return (
      <label
        htmlFor={inputId}
        className={cn(
          'flex w-fit min-h-10 pointer-fine:min-h-0 items-center gap-2 select-none',
          props.disabled ? 'cursor-not-allowed' : 'cursor-pointer'
        )}
      >
        <input
          ref={ref}
          type="checkbox"
          id={inputId}
          className={cn(
            'h-4 w-4 shrink-0 rounded border-border-strong accent-foreground transition motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50',
            className
          )}
          {...props}
        />
        {label && (
          <span
            className={cn(
              'text-sm font-medium text-foreground break-words [word-break:keep-all]',
              props.disabled && 'opacity-50'
            )}
          >
            {label}
          </span>
        )}
      </label>
    );
  }
);
AdminCheckbox.displayName = 'AdminCheckbox';

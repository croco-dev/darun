import { focusRingClassName } from '@darun/ui';

export const cardClassName = 'rounded-card border border-border bg-background shadow-card';

const fieldClassName = `w-full rounded-xl border border-input bg-background text-base text-foreground transition-colors placeholder:text-muted-foreground disabled:cursor-not-allowed disabled:opacity-50 sm:text-sm ${focusRingClassName}`;

export const inputClassName = `h-10 px-3 ${fieldClassName}`;

export const textareaClassName = `min-h-24 px-3 py-2 ${fieldClassName}`;

export const selectClassName = `h-10 appearance-none pl-3 pr-9 ${fieldClassName}`;

export const labelClassName = 'block text-sm font-medium text-foreground';

export const textLinkClassName = `rounded-sm font-medium text-foreground underline underline-offset-4 hover:text-muted-foreground ${focusRingClassName}`;

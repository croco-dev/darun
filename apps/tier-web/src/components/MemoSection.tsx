import type { ReactNode } from 'react';

export function MemoSection({ children }: { children: ReactNode }) {
  return (
    <section aria-labelledby="tier-memo-heading" className="mt-2 max-w-2xl rounded-xl bg-muted px-4 py-3">
      <h2 id="tier-memo-heading" className="text-xs font-semibold text-muted-foreground">
        티어 메모
      </h2>
      {children}
    </section>
  );
}

export function MemoText({ content }: { content: string }) {
  return <p className="mt-1 whitespace-pre-wrap text-sm leading-6 text-foreground">{content}</p>;
}

import { type RefObject, useCallback, useEffect } from 'react';

/** Closes a `<details>` menu on Escape (returning focus to its summary) and on a press outside it. */
export function useDismissableDetails(ref: RefObject<HTMLDetailsElement | null>) {
  const close = useCallback(
    (returnFocus = false) => {
      const details = ref.current;
      if (!details?.open) return;
      details.open = false;
      if (returnFocus) details.querySelector('summary')?.focus();
    },
    [ref]
  );

  useEffect(() => {
    const details = ref.current;
    if (!details) return;

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || !details.open) return;
      event.preventDefault();
      close(true);
    };
    const onPointerDown = (event: PointerEvent) => {
      if (details.open && !details.contains(event.target as Node)) close();
    };

    details.addEventListener('keydown', onKeyDown);
    document.addEventListener('pointerdown', onPointerDown);
    return () => {
      details.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('pointerdown', onPointerDown);
    };
  }, [close, ref]);

  return close;
}

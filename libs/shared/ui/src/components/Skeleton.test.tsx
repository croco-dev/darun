import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { Skeleton } from './Skeleton';

afterEach(cleanup);

describe('Skeleton', () => {
  it('is hidden from assistive technology and keeps the caller size', () => {
    const { container } = render(<Skeleton className="h-6 w-24 rounded-lg" />);
    const block = container.firstElementChild as HTMLElement;

    expect(block).toHaveAttribute('aria-hidden', 'true');
    expect(block.className).toContain('h-6 w-24 rounded-lg');
    expect(block.className).toContain('motion-reduce:animate-none');
  });

  it('uses translucent white on dark backgrounds', () => {
    const { container } = render(<Skeleton tone="dark" />);

    expect((container.firstElementChild as HTMLElement).className).toContain('from-white/10');
  });
});

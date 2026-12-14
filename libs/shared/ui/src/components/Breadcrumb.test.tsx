import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { Breadcrumb } from './Breadcrumb';

afterEach(cleanup);

describe('Breadcrumb', () => {
  it('renders a navigation landmark', () => {
    render(<Breadcrumb items={[{ label: '홈' }]} />);

    expect(screen.getByRole('navigation', { name: 'Breadcrumb' })).toBeInTheDocument();
    expect(screen.getByText('홈')).toHaveAttribute('aria-current', 'page');
  });

  it('renders links for items with href and plain text for current item', () => {
    render(
      <Breadcrumb
        items={[
          { label: '홈', href: '/' },
          { label: '서비스', href: '/services' },
          { label: '상세', ariaCurrent: 'page' },
        ]}
      />
    );

    expect(screen.getByRole('link', { name: '홈' })).toHaveAttribute('href', '/');
    expect(screen.getByRole('link', { name: '서비스' })).toHaveAttribute('href', '/services');
    expect(screen.getByText('상세')).not.toHaveAttribute('href');
    expect(screen.getByText('상세')).toHaveAttribute('aria-current', 'page');
  });

  it('gives links a 40px touch height that only a fine pointer shrinks', () => {
    const { container } = render(<Breadcrumb items={[{ label: '홈', href: '/' }, { label: '상세' }]} />);
    const className = container.querySelector('a')?.className;

    expect(className).toContain('min-h-10');
    expect(className).toContain('pointer-fine:min-h-0');
    // A wide touch screen (tablet) must not shrink the target back to text height.
    expect(className).not.toContain('sm:min-h-0');
  });
});

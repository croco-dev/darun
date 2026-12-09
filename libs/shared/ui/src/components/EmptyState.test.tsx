import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { EmptyState } from './EmptyState';

afterEach(cleanup);

describe('EmptyState', () => {
  it('renders the title as a heading with its description and action', () => {
    render(
      <EmptyState
        title="저장한 화면이 없습니다"
        description="마음에 드는 화면을 저장해 보세요."
        action={<button type="button">화면 둘러보기</button>}
      />
    );

    expect(screen.getByRole('heading', { level: 3, name: '저장한 화면이 없습니다' })).toBeInTheDocument();
    expect(screen.getByText('마음에 드는 화면을 저장해 보세요.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '화면 둘러보기' })).toBeInTheDocument();
  });

  it('can render the title without a heading when the section already has one', () => {
    render(<EmptyState title="결과가 없습니다" titleAs="p" />);

    expect(screen.queryByRole('heading')).toBeNull();
    expect(screen.getByText('결과가 없습니다').tagName).toBe('P');
  });

  it('hides the decorative icon from assistive technology', () => {
    const { container } = render(<EmptyState title="비어 있음" icon={<svg data-testid="icon" />} />);

    expect(container.querySelector('[aria-hidden="true"]')).toContainElement(screen.getByTestId('icon'));
  });

  it('renders an inline empty state as one quiet left-aligned line without a heading', () => {
    const { container } = render(<EmptyState size="inline" title="등록된 정보가 없습니다." />);

    expect(screen.queryByRole('heading')).toBeNull();
    const title = screen.getByText('등록된 정보가 없습니다.');
    expect(title.tagName).toBe('P');
    expect(title.className).toContain('text-muted-foreground');
    expect(container.firstElementChild?.className).toContain('text-left');
    expect(container.firstElementChild?.className).not.toContain('text-center');
  });
});

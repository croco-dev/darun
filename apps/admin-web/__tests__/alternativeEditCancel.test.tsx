// @vitest-environment jsdom
import { useQuery } from '@apollo/client/react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ProductDetailAlternativeSection } from '../features/products/ProductDetailAlternativeSection/ProductDetailAlternativeSection';

vi.mock('@apollo/client/react', () => ({
  useApolloClient: () => ({ refetchQueries: vi.fn() }),
  useQuery: vi.fn(),
}));

vi.mock('../features/products/ProductDetailAlternativeSection/ProductAlternativeManagement', () => ({
  ProductAlternativeManagement: () => null,
}));

vi.mock('@darun/products-feature', () => ({
  EditAlternativeProducts: ({
    onCancel,
    onSavingChange,
  }: {
    onCancel?: () => void;
    onSavingChange?: (saving: boolean) => void;
  }) => {
    const [removed, setRemoved] = useState(false);
    return (
      <div>
        <p>{removed ? '쿠팡 제거 예정' : '쿠팡 연결됨'}</p>
        <button type="button" onClick={() => setRemoved(true)}>
          쿠팡 제거
        </button>
        <button type="button" onClick={onCancel}>
          취소
        </button>
        <button type="button" onClick={() => onSavingChange?.(true)}>
          저장 시작
        </button>
        <button type="button" onClick={() => onSavingChange?.(false)}>
          저장 끝
        </button>
      </div>
    );
  },
}));

afterEach(() => cleanup());

function mockProduct() {
  vi.mocked(useQuery).mockReturnValue({
    data: {
      tempProductBySlug: { id: 'product-a', alternatives: [], manualAlternatives: [{ id: 'alt-1', name: '쿠팡' }] },
    },
    loading: false,
    error: undefined,
    refetch: vi.fn(),
  } as unknown as ReturnType<typeof useQuery>);
}

describe('대안 서비스 편집 취소', () => {
  it('저장하는 동안에는 ESC로 modal이 닫히지 않는다', () => {
    mockProduct();
    render(<ProductDetailAlternativeSection slug="test-slug" />);
    fireEvent.click(screen.getByRole('button', { name: '대안 수정' }));

    fireEvent.click(screen.getByRole('button', { name: '저장 시작' }));
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.getByText('쿠팡 연결됨')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: '저장 끝' }));
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByText('쿠팡 연결됨')).toBeNull();
  });

  it('취소한 편집의 제거 예정 목록은 다시 열었을 때 남지 않는다', () => {
    vi.mocked(useQuery).mockReturnValue({
      data: {
        tempProductBySlug: { id: 'product-a', alternatives: [], manualAlternatives: [{ id: 'alt-1', name: '쿠팡' }] },
      },
      loading: false,
      error: undefined,
      refetch: vi.fn(),
    } as unknown as ReturnType<typeof useQuery>);
    render(<ProductDetailAlternativeSection slug="test-slug" />);

    fireEvent.click(screen.getByRole('button', { name: '대안 수정' }));
    fireEvent.click(screen.getByRole('button', { name: '쿠팡 제거' }));
    expect(screen.getByText('쿠팡 제거 예정')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '취소' }));

    fireEvent.click(screen.getByRole('button', { name: '대안 수정' }));
    expect(screen.getByText('쿠팡 연결됨')).toBeTruthy();
  });
});

it('대안이 없으면 머리 버튼을 「대안 추가」로 보인다', () => {
  vi.mocked(useQuery).mockReturnValue({
    data: { tempProductBySlug: { id: 'product-a', alternatives: [], manualAlternatives: [] } },
    loading: false,
    error: undefined,
    refetch: vi.fn(),
  } as unknown as ReturnType<typeof useQuery>);
  render(<ProductDetailAlternativeSection slug="test-slug" />);
  expect(screen.getByRole('button', { name: '대안 추가' })).toBeTruthy();
  expect(screen.queryByRole('button', { name: '대안 수정' })).toBeNull();
});

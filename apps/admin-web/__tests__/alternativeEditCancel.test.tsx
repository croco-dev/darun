// @vitest-environment jsdom
import { useMutation, useQuery } from '@apollo/client/react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { EditManualAlternativeDescription } from '../features/products/ProductDetailAlternativeSection/EditManualAlternativeDescription';
import { ProductDetailAlternativeSection } from '../features/products/ProductDetailAlternativeSection/ProductDetailAlternativeSection';
import { answerDiscard, closeMethods, closeWindow } from './fixtures/discardPrompt';

vi.mock('@apollo/client/react', () => ({
  useApolloClient: () => ({ refetchQueries: vi.fn() }),
  useQuery: vi.fn(),
  useMutation: vi.fn(),
}));

vi.mock('@mantine/notifications', () => ({ notifications: { show: vi.fn() } }));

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

describe('대안 설명 창 닫기', () => {
  function openDescription() {
    vi.mocked(useMutation).mockReturnValue([
      vi.fn(async () => ({ data: { updateManualAlternativeDescription: true } })),
      { loading: false },
    ] as unknown as ReturnType<typeof useMutation>);
    vi.mocked(useQuery).mockReturnValue({
      data: {
        tempProductBySlug: {
          id: 'product-a',
          manualAlternativeDescription: {
            id: 'relation-1',
            version: '1',
            reasonKo: '배송이 빨라요',
            differenceKo: null,
            reasonEn: null,
            differenceEn: null,
            migration: null,
          },
        },
      },
      loading: false,
      error: undefined,
      refetch: vi.fn(async () => ({})),
    } as unknown as ReturnType<typeof useQuery>);
    const onClose = vi.fn();
    render(
      <EditManualAlternativeDescription
        slug="test-slug"
        alternative={{ id: 'alt-1', name: '쿠팡' }}
        onClose={onClose}
      />
    );
    return onClose;
  }
  const change = (label: string, value: string) =>
    fireEvent.change(screen.getByLabelText(label), { target: { value } });

  it.each(closeMethods)('고친 뒤 %s(으)로 닫으면 버릴지 묻고 계속 수정하면 입력을 남긴다', method => {
    const onClose = openDescription();
    change('내보내기 형식', 'CSV');
    closeWindow('쿠팡 대안 설명', method);
    answerDiscard('계속 수정');
    expect(screen.getByLabelText<HTMLInputElement>('내보내기 형식').value).toBe('CSV');
    expect(onClose).not.toHaveBeenCalled();

    closeWindow('쿠팡 대안 설명', method);
    answerDiscard('변경 내용 버리기');
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('고친 내용을 되돌렸으면 묻지 않고 닫는다', () => {
    const onClose = openDescription();
    change('차이점 (한국어)', '새벽 배송');
    change('차이점 (한국어)', '');
    change('내보내기 형식', 'CSV');
    change('내보내기 형식', '');
    closeWindow('쿠팡 대안 설명', 'Escape');
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('저장하면 묻지 않고 닫는다', async () => {
    const onClose = openDescription();
    change('차이점 (한국어)', '새벽 배송');
    fireEvent.click(screen.getByRole('button', { name: '설명 저장' }));
    await waitFor(() => expect(onClose).toHaveBeenCalledOnce());
    expect(screen.queryByRole('dialog', { name: '저장하지 않고 닫을까요?' })).toBeNull();
  });
});

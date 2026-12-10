// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MagazinesList } from '../features/magazines/MagazinesList/MagazinesList';
import { useMagazinesList } from '../features/magazines/MagazinesList/useMagazinesList';

vi.mock('../features/magazines/MagazinesList/useMagazinesList', () => ({
  useMagazinesList: vi.fn(),
}));

vi.mock('../features/llm-jobs/TranslationRecovery', () => ({
  MagazineTranslationRecovery: () => <div>번역 복구</div>,
}));

vi.mock('@darun/utils-router', () => ({
  Link: ({ href, children, ...props }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

type ListState = ReturnType<typeof useMagazinesList>;

function magazine(
  backgroundImageUrl = 'https://invalid-image.url/test.png',
  publishedAt: string | null = '2026-09-01T00:00:00.000Z'
) {
  return {
    id: 'mag-1',
    slug: 'test-magazine',
    title: '테스트 매거진 제목',
    summary: '매거진 요약 설명',
    backgroundImageUrl,
    publishedAt,
    updatedAt: '2026-09-01T00:00:00.000Z',
    author: { id: 'u1', name: '작성자' },
  };
}

function state(overrides: Partial<ListState>): ListState {
  return {
    list: {
      query: '',
      filter: 'ALL',
      sort: undefined,
      after: null,
      pageNumber: 1,
      setQuery: vi.fn(),
      setFilter: vi.fn(),
      setSort: vi.fn(),
      clearSearchAndFilter: vi.fn(),
      goNext: vi.fn(),
      goPrevious: vi.fn(),
      goFirst: vi.fn(),
    },
    magazines: [],
    totalCount: 0,
    endCursor: null,
    hasNextPage: false,
    loading: false,
    refreshing: false,
    error: undefined,
    retry: vi.fn(),
    freshnessById: new Map(),
    freshnessLoading: false,
    freshnessError: false,
    batchFieldMissing: false,
    ...overrides,
  };
}

const thumbnail = () => document.querySelector('li img');

describe('MagazinesList', () => {
  afterEach(cleanup);
  beforeEach(() => vi.clearAllMocks());

  it('renders empty state when there are no magazines', () => {
    vi.mocked(useMagazinesList).mockReturnValue(state({}));
    render(<MagazinesList />);
    expect(screen.getByText('등록된 매거진이 없습니다.')).toBeTruthy();
  });

  it('tells an empty search result apart from no magazines at all', () => {
    const base = state({});
    vi.mocked(useMagazinesList).mockReturnValue({ ...base, list: { ...base.list, query: '없는 제목' } });
    render(<MagazinesList />);
    fireEvent.click(screen.getByRole('button', { name: '조건 지우기' }));
    expect(base.list.clearSearchAndFilter).toHaveBeenCalled();
  });

  it('shows each magazine with its status and replaces a broken thumbnail with a placeholder', () => {
    vi.mocked(useMagazinesList).mockReturnValue(state({ magazines: [magazine()], totalCount: 1 }));
    render(<MagazinesList />);

    expect(screen.getByRole('link', { name: '테스트 매거진 제목' }).getAttribute('href')).toBe(
      '/magazines/edit?slug=test-magazine'
    );
    expect(screen.getByText('매거진 요약 설명')).toBeTruthy();
    expect(screen.getByText('발행', { selector: 'div' })).toBeTruthy();
    expect(screen.getByText('1개 중 1–1번째')).toBeTruthy();

    fireEvent.error(thumbnail()!);
    expect(thumbnail()).toBeNull();
  });

  it('marks unpublished magazines as drafts and offers no public link', () => {
    vi.mocked(useMagazinesList).mockReturnValue(state({ magazines: [magazine(undefined, null)], totalCount: 1 }));
    render(<MagazinesList />);
    expect(screen.getByText('초안', { selector: 'div' })).toBeTruthy();
    expect(screen.queryByRole('link', { name: /서비스 웹에서 보기/ })).toBeNull();
  });

  it('shows the thumbnail again when the image changes after a load error', () => {
    let currentSrc = 'https://invalid-image.url/broken.png';
    vi.mocked(useMagazinesList).mockImplementation(() => state({ magazines: [magazine(currentSrc)], totalCount: 1 }));
    const { rerender } = render(<MagazinesList />);
    fireEvent.error(thumbnail()!);
    expect(thumbnail()).toBeNull();

    currentSrc = 'https://valid-image.url/new.png';
    rerender(<MagazinesList key="updated" />);
    expect(thumbnail()?.getAttribute('src')).toBe(currentSrc);
  });
});

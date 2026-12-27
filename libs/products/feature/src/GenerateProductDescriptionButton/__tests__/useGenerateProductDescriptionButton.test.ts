import { CombinedGraphQLErrors } from '@apollo/client/errors';
import { useApolloClient, useLazyQuery, useMutation } from '@apollo/client/react';
import { ApplyProductDescriptionCandidateDocument } from '@darun/provider-graphql';
import { notifications } from '@mantine/notifications';
import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@apollo/client/react', async importOriginal => {
  const actual = await importOriginal();
  return {
    ...(actual as Record<string, unknown>),
    useMutation: vi.fn(),
    useLazyQuery: vi.fn(),
    useApolloClient: vi.fn(),
  };
});

vi.mock('@mantine/notifications', () => ({
  notifications: {
    show: vi.fn(),
    hide: vi.fn(),
  },
}));

import { useGenerateProductDescriptionButton } from '../useGenerateProductDescriptionButton';

describe('useGenerateProductDescriptionButton', () => {
  const defaultSlug = 'test-product';
  let generateMutateFn: ReturnType<typeof vi.fn>;
  let applyMutateFn: ReturnType<typeof vi.fn>;
  let lazyQueryFn: ReturnType<typeof vi.fn>;
  let writeQuery: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.clearAllMocks();
    generateMutateFn = vi.fn();
    applyMutateFn = vi.fn();
    lazyQueryFn = vi.fn();
    writeQuery = vi.fn();

    vi.mocked(useApolloClient).mockReturnValue({
      query: vi.fn().mockResolvedValue({}),
      readQuery: vi.fn(),
      writeQuery,
    } as unknown as ReturnType<typeof useApolloClient>);

    vi.mocked(useMutation).mockImplementation((document: unknown) => {
      if (document === ApplyProductDescriptionCandidateDocument) {
        return [applyMutateFn, { loading: false }] as unknown as ReturnType<typeof useMutation>;
      }
      return [generateMutateFn, { loading: false }] as unknown as ReturnType<typeof useMutation>;
    });

    vi.mocked(useLazyQuery).mockReturnValue([lazyQueryFn, { loading: false }] as unknown as ReturnType<
      typeof useLazyQuery
    >);
  });

  it('blocks a completed candidate belonging to another product', async () => {
    const { result } = renderHook(() => useGenerateProductDescriptionButton(defaultSlug));
    lazyQueryFn.mockResolvedValueOnce({
      data: {
        tempProductBySlug: { id: 'prod-1' },
        productDescriptionJob: {
          id: 'wrong-job',
          productId: 'prod-other',
          status: 'completed',
          candidateHtml: '<p>Other</p>',
        },
      },
    });
    act(() => result.current.setJobIdInput('wrong-job'));
    await act(async () => {
      await result.current.handleReopenJob();
    });
    expect(result.current.isPreviewOpen).toBe(false);
    expect(result.current.candidateJob).toBeNull();
    await act(async () => {
      await result.current.handleApply();
    });
    expect(applyMutateFn).not.toHaveBeenCalled();
    expect(notifications.show).toHaveBeenCalledWith(
      expect.objectContaining({ title: '후보 다시 열기 실패', color: 'red' })
    );
  });

  it('calls generateProductDescription mutation with slug and opens preview on immediate completion', async () => {
    const { result } = renderHook(() => useGenerateProductDescriptionButton(defaultSlug));

    generateMutateFn.mockResolvedValueOnce({
      data: {
        generateProductDescription: {
          product: { id: 'prod-1', name: 'Test', description: null },
          job: {
            id: 'job-1',
            productId: 'prod-1',
            status: 'completed',
            message: 'AI 소개를 생성했어요.',
            candidateHtml: '<p>후보 설명</p>',
          },
        },
      },
    });

    await act(async () => {
      await result.current.handleGenerate();
    });

    expect(generateMutateFn).toHaveBeenCalledWith({
      variables: {
        input: { slug: defaultSlug, requestId: expect.any(String) },
      },
      context: {
        timeout: 25000,
      },
    });

    expect(notifications.show).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'AI 소개 초안 생성 완료',
        color: 'teal',
      })
    );
    expect(result.current.candidateJob).toEqual({
      id: 'job-1',
      productId: 'prod-1',
      status: 'completed',
      appliedAt: null,
      candidateHtml: '<p>후보 설명</p>',
      message: 'AI 소개를 생성했어요.',
    });
    expect(result.current.isPreviewOpen).toBe(true);
    expect(writeQuery).not.toHaveBeenCalled();
  });

  it('handles immediate failure when job status is failed', async () => {
    const { result } = renderHook(() => useGenerateProductDescriptionButton(defaultSlug));

    generateMutateFn.mockResolvedValueOnce({
      data: {
        generateProductDescription: {
          product: { id: 'prod-1', name: 'Test', description: null },
          job: {
            id: 'job-1',
            productId: 'prod-1',
            status: 'failed',
            message: 'OpenAI API quota exceeded',
          },
        },
      },
    });

    await act(async () => {
      await result.current.handleGenerate();
    });

    expect(notifications.show).toHaveBeenCalledWith(
      expect.objectContaining({
        title: '생성 실패',
        message: 'OpenAI API quota exceeded',
        color: 'red',
      })
    );
    expect(result.current.isGenerating).toBe(false);
    expect(result.current.candidateJob).toBeNull();
    expect(result.current.isPreviewOpen).toBe(false);
  });

  it('handles mutation error gracefully', async () => {
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { result } = renderHook(() => useGenerateProductDescriptionButton(defaultSlug));

    generateMutateFn.mockRejectedValueOnce(new Error('Network error'));

    await act(async () => {
      await result.current.handleGenerate();
    });

    expect(notifications.hide).toHaveBeenCalledWith(`generating-description-${defaultSlug}`);
    expect(notifications.show).toHaveBeenCalledWith(
      expect.objectContaining({
        title: '생성 실패',
        message: 'Network error',
        color: 'red',
      })
    );
    expect(consoleSpy).toHaveBeenCalledWith('generate description failed:', expect.any(Error));
    consoleSpy.mockRestore();
  });

  it('prevents rapid double-clicks synchronously via ref guard', async () => {
    let resolveMutation: (val: unknown) => void = () => {};
    generateMutateFn.mockReturnValue(
      new Promise(resolve => {
        resolveMutation = resolve;
      })
    );

    const { result } = renderHook(() => useGenerateProductDescriptionButton(defaultSlug));

    let firstPromise: Promise<void>;
    let secondPromise: Promise<void>;
    act(() => {
      firstPromise = result.current.handleGenerate();
      secondPromise = result.current.handleGenerate();
    });

    expect(generateMutateFn).toHaveBeenCalledTimes(1);

    await act(async () => {
      resolveMutation({
        data: {
          generateProductDescription: {
            product: { id: 'prod-1' },
            job: { status: 'completed', id: 'job-1', candidateHtml: '<p>test</p>' },
          },
        },
      });
      await firstPromise;
      await secondPromise;
    });

    expect(result.current.isGenerating).toBe(false);
  });

  it('handles client timeout gracefully when mutation hangs', async () => {
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.useFakeTimers();
    generateMutateFn.mockReturnValue(new Promise(() => {}));

    const { result } = renderHook(() => useGenerateProductDescriptionButton(defaultSlug));

    let generatePromise: Promise<void>;
    act(() => {
      generatePromise = result.current.handleGenerate();
    });

    expect(result.current.isGenerating).toBe(true);

    // 1ms before timeout: still pending
    await act(async () => {
      vi.advanceTimersByTime(24_999);
    });
    expect(result.current.isGenerating).toBe(true);

    // Exactly at timeout
    await act(async () => {
      vi.advanceTimersByTime(1);
      await generatePromise;
    });

    expect(notifications.show).toHaveBeenCalledWith(
      expect.objectContaining({
        title: '생성 실패',
        message: '소개 생성 요청 시간이 초과되었습니다. 잠시 후 다시 시도해주세요.',
        color: 'red',
      })
    );
    expect(result.current.isGenerating).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
    vi.useRealTimers();
    consoleSpy.mockRestore();
  });

  it('polls job status when initial status is pending and opens preview when completed', async () => {
    vi.useFakeTimers();
    generateMutateFn.mockResolvedValueOnce({
      data: {
        generateProductDescription: {
          product: { id: 'prod-1', name: 'Test', description: null },
          job: {
            id: 'job-123',
            productId: 'prod-1',
            status: 'pending',
            message: '대기 중',
          },
        },
      },
    });

    lazyQueryFn.mockResolvedValueOnce({
      data: {
        productDescriptionJob: {
          id: 'job-123',
          status: 'completed',
          message: 'AI 소개를 생성했어요.',
          candidateHtml: '<p>폴링 완료 설명</p>',
        },
      },
    });

    const { result } = renderHook(() => useGenerateProductDescriptionButton(defaultSlug));

    let generatePromise: Promise<void>;
    act(() => {
      generatePromise = result.current.handleGenerate();
    });

    // Advance by poll interval (2000ms)
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2000);
      await generatePromise;
    });

    expect(lazyQueryFn).toHaveBeenCalledWith({
      variables: { id: 'job-123', slug: defaultSlug },
    });

    expect(notifications.show).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'AI 소개 초안 생성 완료',
        color: 'teal',
      })
    );
    expect(result.current.candidateJob).toEqual({
      id: 'job-123',
      productId: null,
      status: 'completed',
      appliedAt: null,
      candidateHtml: '<p>폴링 완료 설명</p>',
      message: 'AI 소개를 생성했어요.',
    });
    expect(result.current.isPreviewOpen).toBe(true);
    expect(result.current.isGenerating).toBe(false);
    vi.useRealTimers();
  });

  it('applies candidate successfully and refetches product queries', async () => {
    generateMutateFn.mockResolvedValueOnce({
      data: {
        generateProductDescription: {
          product: { id: 'prod-1', name: 'Test', description: null },
          job: {
            id: 'job-apply',
            productId: 'prod-1',
            status: 'completed',
            candidateHtml: '<p>적용할 내용</p>',
          },
        },
      },
    });

    applyMutateFn.mockResolvedValueOnce({
      data: {
        applyProductDescriptionCandidate: {
          product: { id: 'prod-1', name: 'Test', description: '<p>적용할 내용</p>' },
          job: {
            id: 'job-apply',
            productId: 'prod-1',
            status: 'completed',
            appliedAt: new Date().toISOString(),
          },
        },
      },
    });

    const { result } = renderHook(() => useGenerateProductDescriptionButton(defaultSlug));

    await act(async () => {
      await result.current.handleGenerate();
    });

    expect(result.current.isPreviewOpen).toBe(true);
    expect(result.current.candidateJob?.id).toBe('job-apply');

    await act(async () => {
      await result.current.handleApply();
    });

    expect(applyMutateFn).toHaveBeenCalledWith({
      variables: { jobId: 'job-apply' },
    });
    expect(notifications.show).toHaveBeenCalledWith(
      expect.objectContaining({
        title: '적용 완료',
        color: 'teal',
      })
    );
    expect(result.current.isPreviewOpen).toBe(false);
    expect(result.current.candidateJob).toBeNull();
    expect(writeQuery).toHaveBeenCalledWith(
      expect.objectContaining({
        variables: { slug: defaultSlug },
        data: {
          tempProductBySlug: expect.objectContaining({
            id: 'prod-1',
            description: '<p>적용할 내용</p>',
          }),
        },
      })
    );
  });

  it('handles error when applying candidate fails', async () => {
    generateMutateFn.mockResolvedValueOnce({
      data: {
        generateProductDescription: {
          product: { id: 'prod-1', name: 'Test', description: null },
          job: {
            id: 'job-stale',
            productId: 'prod-1',
            status: 'completed',
            candidateHtml: '<p>stale candidate</p>',
          },
        },
      },
    });

    applyMutateFn.mockRejectedValueOnce(
      new CombinedGraphQLErrors({
        errors: [
          {
            message: 'Base description has changed since candidate was generated',
            extensions: { code: 'STALE_CANDIDATE' },
          },
        ],
      })
    );

    const { result } = renderHook(() => useGenerateProductDescriptionButton(defaultSlug));

    await act(async () => {
      await result.current.handleGenerate();
    });

    await act(async () => {
      await result.current.handleApply();
    });

    expect(notifications.show).toHaveBeenCalledWith(
      expect.objectContaining({
        title: '적용 실패',
        message: 'Base description has changed since candidate was generated',
        color: 'red',
      })
    );
    expect(result.current.isApplying).toBe(false);
    expect(result.current.isPreviewOpen).toBe(true); // remains open so admin sees what happened
    expect(result.current.staleApplyNotice).toBe('Base description has changed since candidate was generated');
  });

  it('reopens a completed candidate by job ID rendering stored HTML', async () => {
    lazyQueryFn.mockResolvedValueOnce({
      data: {
        tempProductBySlug: { id: 'prod-1' },
        productDescriptionJob: {
          id: 'job-stored',
          productId: 'prod-1',
          status: 'completed',
          appliedAt: '2026-10-01T00:00:00.000Z',
          candidateHtml: '<p>stored bytes</p>',
          message: 'done',
        },
      },
    });

    const { result } = renderHook(() => useGenerateProductDescriptionButton(defaultSlug));

    await act(async () => {
      result.current.setJobIdInput('job-stored');
    });

    await act(async () => {
      await result.current.handleReopenJob();
    });

    expect(lazyQueryFn).toHaveBeenCalledWith({ variables: { id: 'job-stored', slug: defaultSlug } });
    expect(result.current.candidateJob?.candidateHtml).toBe('<p>stored bytes</p>');
    expect(result.current.isPreviewOpen).toBe(true);
  });

  it('rejects reopening a non-completed candidate without clearing stored HTML', async () => {
    generateMutateFn.mockResolvedValueOnce({
      data: {
        generateProductDescription: {
          product: { id: 'prod-1', name: 'Test', description: null },
          job: {
            id: 'job-keep',
            productId: 'prod-1',
            status: 'completed',
            candidateHtml: '<p>keep</p>',
          },
        },
      },
    });
    lazyQueryFn.mockResolvedValueOnce({
      data: {
        tempProductBySlug: { id: 'prod-1' },
        productDescriptionJob: {
          id: 'job-pending',
          productId: 'prod-1',
          status: 'pending',
          candidateHtml: null,
        },
      },
    });

    const { result } = renderHook(() => useGenerateProductDescriptionButton(defaultSlug));

    await act(async () => {
      await result.current.handleGenerate();
    });
    await act(async () => {
      result.current.setJobIdInput('job-pending');
    });
    await act(async () => {
      await result.current.handleReopenJob();
    });

    expect(result.current.candidateJob?.candidateHtml).toBe('<p>keep</p>');
    expect(result.current.isPreviewOpen).toBe(true);
  });

  it('treats superseded polling result as regenerate guidance', async () => {
    vi.useFakeTimers();
    generateMutateFn.mockResolvedValueOnce({
      data: {
        generateProductDescription: {
          product: { id: 'prod-1', name: 'Test', description: null },
          job: { id: 'job-super', productId: 'prod-1', status: 'pending', message: '대기 중' },
        },
      },
    });
    lazyQueryFn.mockResolvedValueOnce({
      data: {
        productDescriptionJob: { id: 'job-super', status: 'superseded', candidateHtml: null },
      },
    });

    const { result } = renderHook(() => useGenerateProductDescriptionButton(defaultSlug));

    let generatePromise: Promise<void>;
    act(() => {
      generatePromise = result.current.handleGenerate();
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2000);
      await generatePromise;
    });

    expect(notifications.show).toHaveBeenCalledWith(expect.objectContaining({ title: '후보 폐기', color: 'red' }));
    expect(result.current.candidateJob).toBeNull();
    expect(result.current.isPreviewOpen).toBe(false);
    vi.useRealTimers();
  });
  it('opens a legacy stored candidate directly from the route and refuses another product', async () => {
    lazyQueryFn.mockResolvedValue({
      data: {
        tempProductBySlug: { id: 'prod-1' },
        productDescriptionJob: {
          id: 'legacy-route',
          productId: 'prod-1',
          status: 'completed',
          candidateHtml: '<h2>저장된 제목</h2><p>원본 본문</p>',
          appliedAt: null,
        },
      },
    });
    const { result, rerender } = renderHook(({ id }) => useGenerateProductDescriptionButton(defaultSlug, id), {
      initialProps: { id: 'legacy-route' },
    });
    await act(async () => {});
    expect(result.current.isPreviewOpen).toBe(true);
    expect(result.current.candidateJob?.candidateHtml).toContain('<h2>저장된 제목</h2>');
    lazyQueryFn.mockResolvedValue({
      data: {
        tempProductBySlug: { id: 'prod-1' },
        productDescriptionJob: {
          id: 'foreign',
          productId: 'prod-2',
          status: 'completed',
          candidateHtml: '<p>다른 제품</p>',
        },
      },
    });
    rerender({ id: 'foreign' });
    await act(async () => {});
    expect(result.current.candidateJob).toBeNull();
    expect(result.current.isPreviewOpen).toBe(false);
    expect(notifications.show).toHaveBeenCalledWith(
      expect.objectContaining({ title: '후보 다시 열기 실패', message: expect.stringContaining('다른 제품') })
    );
  });

  describe('waiting again for the job in the address', () => {
    const response = (status: string) => ({
      data: {
        tempProductBySlug: { id: 'prod-1' },
        productDescriptionJob: { id: 'job-1', productId: 'prod-1', status, candidateHtml: '<p>후보</p>' },
      },
    });

    beforeEach(() => {
      vi.useFakeTimers();
      vi.spyOn(console, 'warn').mockImplementation(() => {});
      return () => {
        vi.useRealTimers();
        vi.restoreAllMocks();
      };
    });

    it('opens the candidate when one status check fails and the next one finds it completed', async () => {
      lazyQueryFn
        .mockResolvedValueOnce(response('in_progress'))
        .mockRejectedValueOnce(new Error('Failed to fetch'))
        .mockResolvedValue(response('completed'));
      const { result } = renderHook(() => useGenerateProductDescriptionButton(defaultSlug, 'job-1'));

      await act(() => vi.advanceTimersByTimeAsync(4_000));

      expect(result.current.isPreviewOpen).toBe(true);
      expect(result.current.candidateJob?.id).toBe('job-1');
      expect(notifications.show).not.toHaveBeenCalled();
    });

    it('stops with a notice when every later status check fails until the waiting time ends', async () => {
      lazyQueryFn.mockResolvedValueOnce(response('pending')).mockRejectedValue(new Error('Failed to fetch'));
      const { result } = renderHook(() => useGenerateProductDescriptionButton(defaultSlug, 'job-1'));

      await act(() => vi.advanceTimersByTimeAsync(178_000));
      expect(result.current.isReopening).toBe(true);
      await act(() => vi.advanceTimersByTimeAsync(4_000));

      expect(result.current.isReopening).toBe(false);
      expect(notifications.show).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ title: '화면 대기 종료' }));
      const checks = lazyQueryFn.mock.calls.length;
      await act(() => vi.advanceTimersByTimeAsync(10_000));
      expect(lazyQueryFn).toHaveBeenCalledTimes(checks);
    });

    it('still reports a failed job at once', async () => {
      lazyQueryFn.mockResolvedValue(response('failed'));
      renderHook(() => useGenerateProductDescriptionButton(defaultSlug, 'job-1'));
      await act(() => vi.advanceTimersByTimeAsync(0));
      expect(lazyQueryFn).toHaveBeenCalledTimes(1);
      expect(notifications.show).toHaveBeenCalledWith(expect.objectContaining({ title: '후보 다시 열기 실패' }));
    });
  });

  describe('a failed job', () => {
    const exhausted =
      '여러 번 시도했지만 제한 시간 안에 소개를 만들지 못했습니다. 다시 생성할 수 있습니다. 계속 실패하면 「생성 근거 선택」에서 근거를 줄여 주세요.';
    const unknown = 'AI 소개 생성에 실패했습니다. LLM 작업 목록에서 원인을 확인해 주세요.';
    const answer = (status: string, error: string) => ({
      data: {
        tempProductBySlug: { id: 'prod-1' },
        productDescriptionJob: {
          id: 'job-1',
          productId: 'prod-1',
          status,
          error,
          message: 'AI 소개 생성에 실패했습니다.',
          candidateHtml: null,
        },
      },
    });

    it('explains exhausted retries while the screen is waiting', async () => {
      vi.useFakeTimers();
      generateMutateFn.mockResolvedValueOnce({
        data: {
          generateProductDescription: {
            product: { id: 'prod-1' },
            job: { id: 'job-1', productId: 'prod-1', status: 'pending' },
          },
        },
      });
      lazyQueryFn.mockResolvedValue(answer('failed', 'RETRY_EXHAUSTED'));
      const { result } = renderHook(() => useGenerateProductDescriptionButton(defaultSlug));
      await act(async () => {
        const generating = result.current.handleGenerate();
        await vi.advanceTimersByTimeAsync(2_000);
        await generating;
      });
      vi.useRealTimers();
      expect(notifications.show).toHaveBeenCalledWith(
        expect.objectContaining({ title: '생성 실패', message: exhausted })
      );
    });

    it.each([
      ['failed', 'RETRY_EXHAUSTED', exhausted],
      ['failed', 'UNLISTED_CODE', unknown],
      [
        'superseded',
        'stale: 제품 정보가 생성 도중 변경되었습니다.',
        '제품 정보 변경으로 후보가 폐기되었습니다. 다시 생성해 주세요.',
      ],
    ])('explains a %s job (%s) opened by its address or its ID', async (status, error, message) => {
      lazyQueryFn.mockResolvedValue(answer(status, error));
      const notice = expect.objectContaining({ title: '후보 다시 열기 실패', message });

      const address = renderHook(() => useGenerateProductDescriptionButton(defaultSlug, 'job-1'));
      await act(async () => {});
      expect(notifications.show).toHaveBeenCalledExactlyOnceWith(notice);
      address.unmount();
      vi.mocked(notifications.show).mockClear();

      const { result } = renderHook(() => useGenerateProductDescriptionButton(defaultSlug));
      act(() => result.current.setJobIdInput('job-1'));
      await act(() => result.current.handleReopenJob());
      expect(notifications.show).toHaveBeenCalledExactlyOnceWith(notice);
    });
  });

  describe('the finished candidate in the address', () => {
    const openCandidate = async () => {
      lazyQueryFn.mockResolvedValue({
        data: {
          tempProductBySlug: { id: 'prod-1' },
          productDescriptionJob: {
            id: 'job-1',
            productId: 'prod-1',
            status: 'completed',
            candidateHtml: '<p>후보</p>',
          },
        },
      });
      const onJobChange = vi.fn();
      const { result } = renderHook(() => useGenerateProductDescriptionButton(defaultSlug, 'job-1', onJobChange));
      await act(async () => {});
      expect(result.current.isPreviewOpen).toBe(true);
      return { result, onJobChange };
    };

    it('leaves the address once it is applied', async () => {
      applyMutateFn.mockResolvedValue({
        data: {
          applyProductDescriptionCandidate: {
            alreadyApplied: false,
            product: { id: 'prod-1', name: 'Test', description: '<p>후보</p>' },
            job: { id: 'job-1', status: 'completed' },
          },
        },
      });
      const { result, onJobChange } = await openCandidate();
      await act(() => result.current.handleApply());
      expect(onJobChange).toHaveBeenCalledExactlyOnceWith(undefined);
    });

    it('leaves the address once it is imported into the draft', async () => {
      const { result, onJobChange } = await openCandidate();
      await act(() => result.current.handleApply(async () => {}));
      expect(onJobChange).toHaveBeenCalledExactlyOnceWith(undefined);
    });

    it('stays in the address when it is closed without applying or cannot be applied', async () => {
      const { result, onJobChange } = await openCandidate();
      applyMutateFn.mockRejectedValue(new Error('network'));
      await act(() => result.current.handleApply());
      act(() => result.current.closePreview());
      expect(onJobChange).not.toHaveBeenCalled();
    });
  });

  it('does not reinterpret a message-only error as STALE_CANDIDATE', async () => {
    generateMutateFn.mockResolvedValue({
      data: {
        generateProductDescription: { job: { id: 'not-stale', status: 'completed', candidateHtml: '<p>후보</p>' } },
      },
    });
    applyMutateFn.mockRejectedValue(new Error('Base description has changed'));
    const { result } = renderHook(() => useGenerateProductDescriptionButton(defaultSlug));
    await act(async () => {
      await result.current.handleGenerate();
      await result.current.handleApply();
    });
    expect(result.current.staleApplyNotice).toBeNull();
  });
});

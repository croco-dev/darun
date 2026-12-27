'use client';

import { gql } from '@apollo/client';
import { CombinedGraphQLErrors } from '@apollo/client/errors';
import { useMutation, useQuery } from '@apollo/client/react';
import {
  AdminProductVisibilityDocument,
  type AdminProductVisibilityFieldsFragment,
  AdminProductVisibilityFieldsFragmentDoc,
  SetAdminProductVisibilityDocument,
  type SetAdminProductVisibilityInput,
  useFragment as readFragment,
} from '@darun/provider-graphql';
import { Button, Chip } from '@darun/ui';
import { AdminActions, AdminField, AdminModal, AdminTextarea } from '@darun/ui-admin';
import { useEffect, useRef, useState, type FormEvent } from 'react';

gql`
  fragment AdminProductVisibilityFields on AdminProductVisibility {
    productId
    revision
    publishedAt
    paused
    canChange
    pauseReason
    searchStatus
  }

  query AdminProductVisibility($slug: String!) {
    adminProductVisibility(slug: $slug) {
      ...AdminProductVisibilityFields
    }
  }

  mutation SetAdminProductVisibility($input: SetAdminProductVisibilityInput!) {
    setAdminProductVisibility(input: $input) {
      ...AdminProductVisibilityFields
    }
  }
`;

function latestVisibility(
  observed: AdminProductVisibilityFieldsFragment | null | undefined,
  committed: AdminProductVisibilityFieldsFragment | undefined
) {
  if (committed && (!observed || BigInt(committed.revision) > BigInt(observed.revision))) return committed;
  return observed;
}

function isPublic(visibility: AdminProductVisibilityFieldsFragment | null | undefined) {
  return Boolean(visibility?.publishedAt && !visibility.paused);
}

export function ProductVisibilityControl({
  slug,
  onChanged,
}: {
  slug: string;
  onChanged?: (productId: string) => void;
}) {
  const {
    data,
    error: loadError,
    refetch,
    startPolling,
    stopPolling,
  } = useQuery(AdminProductVisibilityDocument, {
    variables: { slug },
    fetchPolicy: 'network-only',
  });
  const [save, { loading }] = useMutation(SetAdminProductVisibilityDocument, {
    update: (cache, { data: result }) => {
      if (!result) return;
      cache.writeQuery({
        query: AdminProductVisibilityDocument,
        variables: { slug },
        data: { adminProductVisibility: result.setAdminProductVisibility },
      });
    },
  });
  const [draft, setDraft] = useState<SetAdminProductVisibilityInput | null>(null);
  const refreshRequest = useRef<symbol | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [committed, setCommitted] = useState<AdminProductVisibilityFieldsFragment>();
  const visibility = latestVisibility(
    readFragment(AdminProductVisibilityFieldsFragmentDoc, data?.adminProductVisibility),
    committed
  );
  const observedProductId = visibility?.productId;
  const publiclyVisible = isPublic(visibility);
  const lastVisibility = useRef<{ productId: string; publiclyVisible: boolean } | undefined>(undefined);

  useEffect(() => {
    if (!observedProductId) return;
    const previous = lastVisibility.current;
    lastVisibility.current = { productId: observedProductId, publiclyVisible };
    if (previous?.productId === observedProductId && previous.publiclyVisible !== publiclyVisible) {
      onChanged?.(observedProductId);
    }
  }, [observedProductId, onChanged, publiclyVisible]);

  const searchPending = ['pending', 'in_progress'].includes(visibility?.searchStatus ?? '');
  const searchFailed = visibility?.searchStatus === 'failed';
  const searchPollInterval = searchPending ? 5_000 : searchFailed ? 30_000 : 0;

  useEffect(() => {
    if (searchPollInterval) startPolling(searchPollInterval);
    return stopPolling;
  }, [searchPollInterval, startPolling, stopPolling]);

  if (!visibility) {
    if (!loadError) return null;
    return (
      <div role="alert" className="flex flex-wrap items-center gap-2 text-sm text-destructive">
        공개 상태를 불러오지 못했습니다.
        <Button
          type="button"
          size="sm"
          variant="contained"
          color="secondary"
          onClick={() => void refetch().catch(() => {})}
        >
          다시 불러오기
        </Button>
      </div>
    );
  }

  function replaceDraft(value: SetAdminProductVisibilityInput | null) {
    refreshRequest.current = null;
    setDraft(value);
  }

  function close() {
    if (loading) return;
    replaceDraft(null);
    setError('');
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draft || loading) return;
    refreshRequest.current = null;
    setError('');
    try {
      const result = await save({ variables: { input: draft } });
      const saved = readFragment(AdminProductVisibilityFieldsFragmentDoc, result.data?.setAdminProductVisibility);
      if (!saved) throw new Error('Visibility response missing');
      setCommitted(saved);
      if (saved.paused === draft.visible) {
        setNotice(saved.paused ? '현재 상품은 공개 중지 상태입니다.' : '현재 상품은 공개 중입니다.');
      } else {
        setNotice(saved.paused ? '상품 공개가 중지되었습니다.' : '상품을 다시 공개했습니다.');
      }
      replaceDraft(null);
      if (isPublic(saved) === publiclyVisible) onChanged?.(saved.productId);
    } catch (failure) {
      const stale =
        CombinedGraphQLErrors.is(failure) &&
        failure.errors.some(item => item.extensions?.code === 'PRODUCT_VISIBILITY_STALE');
      setError(
        stale
          ? '상품이 변경되었습니다. 최신 상태를 확인한 뒤 다시 저장해 주세요.'
          : '공개 상태를 확인하지 못했습니다. 다시 시도해 주세요.'
      );
    }
  }

  async function refreshDraft() {
    if (!draft || loading) return;
    const request = Symbol();
    refreshRequest.current = request;
    try {
      const { data: latest } = await refetch();
      if (refreshRequest.current !== request) return;
      const state = latestVisibility(
        readFragment(AdminProductVisibilityFieldsFragmentDoc, latest?.adminProductVisibility),
        committed
      );
      if (!state || !state.canChange) {
        setError('현재 공개 상태를 변경할 수 없습니다.');
        return;
      }
      if (draft.visible !== state.paused) {
        setNotice(state.paused ? '현재 상품은 공개 중지 상태입니다.' : '현재 상품은 공개 중입니다.');
        close();
        return;
      }
      replaceDraft({ ...draft, expectedRevision: state.revision, requestId: crypto.randomUUID() });
      setError('');
    } catch {
      if (refreshRequest.current === request) {
        setError('최신 공개 상태를 불러오지 못했습니다. 다시 시도해 주세요.');
      }
    } finally {
      if (refreshRequest.current === request) refreshRequest.current = null;
    }
  }

  return (
    <section className="text-sm" aria-label="상품 공개 상태">
      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
        <div className="min-w-0 space-y-1">
          <Chip color={visibility.publishedAt ? (visibility.paused ? 'danger' : 'success') : 'filledGray'}>
            {visibility.publishedAt ? (visibility.paused ? '공개 중지' : '공개 중') : '미발행'}
          </Chip>
          {visibility.pauseReason && (
            <span className="block break-words text-xs text-muted-foreground">{visibility.pauseReason}</span>
          )}
        </div>
        {visibility.canChange && (
          <Button
            variant="text"
            color="secondary"
            size="sm"
            onClick={() =>
              replaceDraft({
                productId: visibility.productId,
                visible: visibility.paused,
                expectedRevision: visibility.revision,
                requestId: crypto.randomUUID(),
                reason: '',
              })
            }
          >
            {visibility.paused ? '다시 공개' : '공개 중지'}
          </Button>
        )}
      </div>
      <p aria-live="polite" className="mt-1 text-xs text-muted-foreground empty:hidden">
        {notice}
        {/* The search row shows the steady state; this line only follows a change made here. */}
        {notice && searchPending && ' 검색 색인 반영을 기다리고 있습니다.'}
        {notice && searchFailed && ' 검색 색인 반영에 실패했습니다. 검색 색인을 다시 요청할 수 있습니다.'}
      </p>
      <AdminModal opened={draft !== null} onClose={close} title={draft?.visible ? '상품 다시 공개' : '상품 공개 중지'}>
        {draft && (
          <form onSubmit={submit} className="grid gap-4">
            <p className="text-sm text-muted-foreground">
              {draft.visible
                ? '기존 주소와 최초 발행일로 상품을 다시 공개합니다.'
                : '공개 목록과 상세에서 상품을 숨깁니다. 상품 원문, 기능, 스크린샷과 플로는 관리자에서 계속 편집할 수 있습니다.'}
            </p>
            {!draft.visible && (
              <AdminField label="중지 사유" optional>
                <AdminTextarea
                  rows={3}
                  maxLength={500}
                  value={draft.reason ?? ''}
                  disabled={loading}
                  onChange={event =>
                    replaceDraft({ ...draft, reason: event.target.value, requestId: crypto.randomUUID() })
                  }
                />
              </AdminField>
            )}
            {error && (
              <div className="grid justify-items-start gap-2">
                <p role="alert" className="text-sm text-destructive">
                  {error}
                </p>
                <Button
                  type="button"
                  variant="contained"
                  color="secondary"
                  size="sm"
                  onClick={() => void refreshDraft()}
                >
                  최신 상태 확인
                </Button>
              </div>
            )}
            <AdminActions className="pt-2">
              <Button type="button" variant="contained" color="secondary" size="sm" disabled={loading} onClick={close}>
                취소
              </Button>
              <Button
                type="submit"
                variant={draft.visible ? 'contained' : undefined}
                color={draft.visible ? 'primary' : 'danger'}
                size="sm"
                disabled={loading}
              >
                {loading ? '저장 중…' : draft.visible ? '다시 공개' : '공개 중지'}
              </Button>
            </AdminActions>
          </form>
        )}
      </AdminModal>
    </section>
  );
}

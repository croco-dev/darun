'use client';

import { gql } from '@apollo/client';
import { CombinedGraphQLErrors } from '@apollo/client/errors';
import { useApolloClient, useMutation, useQuery } from '@apollo/client/react';
import {
  AdminProductDiscontinuationNoticeDocument,
  DiscontinuationNoticeAdminFieldsFragmentDoc,
  type DiscontinuationNoticeAdminFieldsFragment,
  PublishAdminProductDiscontinuationNoticeDocument,
  WithdrawAdminProductDiscontinuationNoticeDocument,
  useFragment as readFragment,
} from '@darun/provider-graphql';
import { Button, Chip } from '@darun/ui';
import {
  AdminActions,
  AdminField,
  AdminInput,
  AdminModal,
  FieldConflictChoice,
  rebaseFields,
  useDiscardConfirmation,
} from '@darun/ui-admin';
import { useState, type FormEvent } from 'react';

gql`
  fragment DiscontinuationNoticeAdminFields on AdminProductDiscontinuationNotice {
    productId
    productName
    version
    published
    canPublish
    canWithdraw
    notice {
      name
      endedOn
      officialUrl
      successorSlug
    }
  }

  query AdminProductDiscontinuationNotice($slug: String!) {
    adminProductDiscontinuationNotice(slug: $slug) {
      ...DiscontinuationNoticeAdminFields
    }
  }

  mutation PublishAdminProductDiscontinuationNotice(
    $productId: ID!
    $expectedVersion: String!
    $notice: PublishDiscontinuationNoticeInput!
  ) {
    publishAdminProductDiscontinuationNotice(
      productId: $productId
      expectedVersion: $expectedVersion
      notice: $notice
    ) {
      ...DiscontinuationNoticeAdminFields
    }
  }

  mutation WithdrawAdminProductDiscontinuationNotice($productId: ID!, $expectedVersion: String!) {
    withdrawAdminProductDiscontinuationNotice(productId: $productId, expectedVersion: $expectedVersion) {
      ...DiscontinuationNoticeAdminFields
    }
  }
`;

type NoticeDraft = { name: string; endedOn: string; officialUrl: string; successorSlug: string };
type NoticeAction =
  | {
      kind: 'publish';
      seen: DiscontinuationNoticeAdminFieldsFragment;
      withdrawn: boolean;
      opened: NoticeDraft;
      draft: NoticeDraft;
      conflicts: (keyof NoticeDraft)[];
    }
  | { kind: 'withdraw'; seen: DiscontinuationNoticeAdminFieldsFragment };

const fieldLabels = [
  ['name', '공개 이름'],
  ['endedOn', '종료일'],
  ['officialUrl', '공식 공지 URL'],
  ['successorSlug', '후속 제품 주소'],
] as const;

const noticeValues = ({ productName, notice }: DiscontinuationNoticeAdminFieldsFragment): NoticeDraft => ({
  name: notice?.name ?? productName,
  endedOn: notice?.endedOn ?? '',
  officialUrl: notice?.officialUrl ?? '',
  successorSlug: notice?.successorSlug ?? '',
});

const isWithdrawnSince = (
  { published, notice }: DiscontinuationNoticeAdminFieldsFragment,
  latest: DiscontinuationNoticeAdminFieldsFragment
) => !latest.published && latest.notice !== null && (published || notice === null);

const isEdited = (opened: NoticeDraft, draft: NoticeDraft) =>
  draft.name !== opened.name ||
  draft.endedOn !== opened.endedOn ||
  draft.officialUrl !== opened.officialUrl ||
  draft.successorSlug !== opened.successorSlug;

export function ProductDiscontinuationNoticeControl({ slug }: { slug: string }) {
  const client = useApolloClient();
  const {
    data,
    loading,
    error: loadError,
    refetch,
  } = useQuery(AdminProductDiscontinuationNoticeDocument, {
    variables: { slug },
    fetchPolicy: 'network-only',
  });
  const state = readFragment(DiscontinuationNoticeAdminFieldsFragmentDoc, data?.adminProductDiscontinuationNotice);
  const [publish, { loading: publishing }] = useMutation(PublishAdminProductDiscontinuationNoticeDocument);
  const [withdraw, { loading: withdrawing }] = useMutation(WithdrawAdminProductDiscontinuationNoticeDocument);
  const [action, setAction] = useState<NoticeAction | null>(null);
  const [error, setError] = useState('');
  const [stale, setStale] = useState(false);
  const [message, setMessage] = useState('');
  const pending = publishing || withdrawing;
  const withdrawn = action?.kind === 'publish' && action.withdrawn;
  const undecided = action?.kind === 'publish' && action.conflicts.length > 0;
  const { confirmDiscard, discardGuard } = useDiscardConfirmation(
    action?.kind === 'publish' && isEdited(action.opened, action.draft)
  );

  function start(next: NoticeAction | null) {
    setAction(next);
    setError('');
    setStale(false);
    setMessage('');
  }

  function startPublish(state: DiscontinuationNoticeAdminFieldsFragment) {
    const opened = noticeValues(state);
    start({ kind: 'publish', seen: state, withdrawn: false, opened, draft: opened, conflicts: [] });
  }

  function close() {
    if (!pending) confirmDiscard(() => start(null));
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!withdrawn) void save();
  }

  async function save() {
    if (!action || !state || pending || stale || undecided) return;
    setError('');
    const variables = { productId: state.productId, expectedVersion: action.seen.version };
    try {
      const saved =
        action.kind === 'publish'
          ? (await publish({ variables: { ...variables, notice: action.draft } })).data
              ?.publishAdminProductDiscontinuationNotice
          : (await withdraw({ variables })).data?.withdrawAdminProductDiscontinuationNotice;
      if (!saved) throw new Error('Discontinuation notice response missing');
      client.writeQuery({
        query: AdminProductDiscontinuationNoticeDocument,
        variables: { slug },
        data: { adminProductDiscontinuationNotice: saved },
      });
      setAction(null);
      setMessage(action.kind === 'publish' ? '종료 안내를 공개했습니다.' : '종료 안내를 철회했습니다.');
    } catch (failure) {
      const code = CombinedGraphQLErrors.is(failure) ? failure.errors[0]?.extensions?.code : undefined;
      if (code === 'DISCONTINUATION_NOTICE_STALE' || code === 'DISCONTINUATION_NOTICE_UNAVAILABLE') {
        setStale(true);
        setError('상품이나 종료 안내가 변경되었습니다. 최신 상태를 확인해 주세요.');
      } else if (code === 'DISCONTINUATION_SUCCESSOR_NOT_PUBLIC') {
        setError('현재 공개 중인 후속 제품의 주소를 입력하거나 입력란을 비워 주세요.');
      } else if (code === 'BAD_USER_INPUT') {
        setError('공개 이름, 종료일, 공식 공지 주소를 확인해 주세요.');
      } else {
        setError('종료 안내를 변경하지 못했습니다.');
      }
    }
  }

  async function refresh() {
    setError('');
    try {
      const result = await refetch();
      const latest = readFragment(
        DiscontinuationNoticeAdminFieldsFragmentDoc,
        result.data?.adminProductDiscontinuationNotice
      );
      if (action?.kind === 'publish' && latest?.canPublish) {
        const latestValues = noticeValues(latest);
        setAction(current =>
          current?.kind === 'publish'
            ? {
                ...current,
                ...rebaseFields({ opened: current.opened, draft: current.draft, latest: latestValues }),
                seen: latest,
                withdrawn: isWithdrawnSince(current.seen, latest) || (current.withdrawn && !latest.published),
                opened: latestValues,
              }
            : current
        );
        setStale(false);
        setMessage('최신 상태를 불러왔습니다. 입력한 내용을 확인한 뒤 공개해 주세요.');
      } else {
        start(null);
      }
    } catch {
      setError('최신 상태를 불러오지 못했습니다. 다시 시도해 주세요.');
    }
  }

  return (
    <section className="space-y-1 text-sm" aria-label="종료 안내">
      {loadError && !action ? (
        <div className="flex flex-wrap items-center gap-2">
          <p role="alert">종료 안내를 불러오지 못했습니다.</p>
          <Button
            type="button"
            variant="text"
            size="sm"
            disabled={loading}
            onClick={() => void refetch().catch(() => {})}
          >
            다시 시도
          </Button>
        </div>
      ) : state ? (
        <div className="flex flex-wrap items-center gap-2">
          <Chip color={state.published ? 'success' : 'filledGray'}>
            {state.published ? '안내 공개 중' : '안내 비공개'}
          </Chip>
          {state.canPublish && (
            <Button type="button" variant="text" color="secondary" size="sm" onClick={() => startPublish(state)}>
              {state.published ? '종료 안내 수정' : '종료 안내 작성'}
            </Button>
          )}
          {state.canWithdraw && (
            <Button
              type="button"
              variant="text"
              color="danger"
              size="sm"
              onClick={() => start({ kind: 'withdraw', seen: state })}
            >
              종료 안내 철회
            </Button>
          )}
        </div>
      ) : loading ? (
        <p role="status">종료 안내 확인 중</p>
      ) : (
        <p>종료 안내를 관리할 서비스가 없습니다.</p>
      )}
      {!action && message && <p role="status">{message}</p>}
      <AdminModal
        opened={action !== null}
        onClose={close}
        title={action?.kind === 'withdraw' ? '종료 안내 철회' : '종료 안내 공개'}
      >
        {action && (
          <form onSubmit={submit} className="grid gap-4">
            {action.kind === 'publish' ? (
              <fieldset disabled={pending || loading} className="grid min-w-0 gap-4">
                <p>아래 내용만 기존 서비스 주소와 검색에 공개합니다.</p>
                <AdminField label="공개 이름">
                  <AdminInput
                    required
                    maxLength={255}
                    value={action.draft.name}
                    onChange={event => setAction({ ...action, draft: { ...action.draft, name: event.target.value } })}
                  />
                </AdminField>
                <AdminField label="종료일">
                  <AdminInput
                    required
                    type="date"
                    value={action.draft.endedOn}
                    onChange={event =>
                      setAction({ ...action, draft: { ...action.draft, endedOn: event.target.value } })
                    }
                  />
                </AdminField>
                <AdminField label="공식 공지 URL">
                  <AdminInput
                    required
                    type="url"
                    maxLength={2048}
                    value={action.draft.officialUrl}
                    onChange={event =>
                      setAction({ ...action, draft: { ...action.draft, officialUrl: event.target.value } })
                    }
                  />
                </AdminField>
                <AdminField label="후속 제품 주소의 마지막 부분" optional>
                  <AdminInput
                    maxLength={100}
                    placeholder="/products/notion → notion"
                    value={action.draft.successorSlug}
                    onChange={event =>
                      setAction({ ...action, draft: { ...action.draft, successorSlug: event.target.value } })
                    }
                  />
                </AdminField>
                {fieldLabels.map(([field, label]) => {
                  if (!action.conflicts.includes(field)) return null;
                  const conflicts = action.conflicts.filter(item => item !== field);
                  return (
                    <FieldConflictChoice
                      key={field}
                      label={label}
                      latest={action.opened[field]}
                      mine={action.draft[field]}
                      onKeepMine={() => setAction({ ...action, conflicts })}
                      onUseLatest={() =>
                        setAction({ ...action, conflicts, draft: { ...action.draft, [field]: action.opened[field] } })
                      }
                    />
                  );
                })}
              </fieldset>
            ) : (
              <p>종료 안내를 기존 서비스 주소와 검색에서 숨깁니다. 서비스 공개 중지는 유지됩니다.</p>
            )}
            {error && (
              <p role="alert" className="text-destructive">
                {error}
              </p>
            )}
            {withdrawn ? (
              <p role="alert" className="text-destructive">
                그사이 종료 안내가 비공개로 바뀌었습니다. 다른 관리자가 안내를 철회했거나 서비스를 다시 공개했다가
                중지했을 수 있습니다. 작성하던 내용은 남아 있습니다. 그래도 공개하려면 ‘다시 공개’를 눌러 주세요.
              </p>
            ) : (
              message && <p role="status">{message}</p>
            )}
            {stale && (
              <Button
                type="button"
                variant="text"
                color="secondary"
                size="sm"
                disabled={loading}
                onClick={() => void refresh()}
              >
                최신 상태 확인
              </Button>
            )}
            <AdminActions>
              <Button type="button" variant="contained" color="secondary" size="sm" disabled={pending} onClick={close}>
                취소
              </Button>
              {withdrawn ? (
                <Button
                  key="republish"
                  type="button"
                  variant="contained"
                  color="primary"
                  size="sm"
                  disabled={pending || stale || undecided}
                  onClick={event => {
                    if (event.currentTarget.form?.reportValidity()) void save();
                  }}
                >
                  다시 공개
                </Button>
              ) : (
                <Button
                  key="submit"
                  type="submit"
                  variant="contained"
                  color={action.kind === 'withdraw' ? 'danger' : 'primary'}
                  size="sm"
                  disabled={pending || stale || undecided}
                >
                  {action.kind === 'withdraw' ? '안내 철회' : '안내 공개'}
                </Button>
              )}
            </AdminActions>
          </form>
        )}
      </AdminModal>
      {discardGuard}
    </section>
  );
}

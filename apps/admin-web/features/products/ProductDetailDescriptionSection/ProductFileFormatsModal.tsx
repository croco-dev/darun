'use client';

import { CombinedGraphQLErrors } from '@apollo/client/errors';
import { useMutation, useQuery } from '@apollo/client/react';
import { graphql, type FileFormatAction } from '@darun/provider-graphql';
import { Button } from '@darun/ui';
import {
  AdminActions,
  AdminEmptyState,
  AdminField,
  AdminInput,
  AdminLoadingState,
  AdminModal,
  AdminSelect,
  useDiscardConfirmation,
} from '@darun/ui-admin';
import { useRef, useState, type FormEvent } from 'react';

const listFormats = graphql(`
  query AdminFileFormatsOnProduct($slug: String!) {
    adminProductFileFormats(slug: $slug) {
      productId
      items {
        extension
        action
        sourceUrl
      }
    }
  }
`);
const saveFormat = graphql(`
  mutation SaveFileFormatOnProduct($input: SaveAdminProductFileFormatInput!) {
    saveAdminProductFileFormat(input: $input) {
      extension
      action
      sourceUrl
    }
  }
`);
const removeFormat = graphql(`
  mutation RemoveFileFormatOnProduct($productId: ID!, $extension: String!, $action: FileFormatAction!) {
    removeAdminProductFileFormat(productId: $productId, extension: $extension, action: $action)
  }
`);

const actions = [
  { value: 'VIEW', label: '보기' },
  { value: 'EDIT', label: '편집' },
  { value: 'EXPORT', label: '내보내기' },
] as const;

type Format = { extension: string; action: FileFormatAction; sourceUrl: string };
const newFormat: Format = { extension: '', action: 'VIEW', sourceUrl: '' };
const formatKey = ({ extension, action }: Format) => `${extension}:${action}`;

export function ProductFileFormatsModal({ slug, onClose }: Readonly<{ slug: string; onClose: () => void }>) {
  const { data, loading, error, refetch } = useQuery(listFormats, { variables: { slug }, fetchPolicy: 'network-only' });
  const [save] = useMutation(saveFormat);
  const [remove] = useMutation(removeFormat);
  const [draft, setDraft] = useState(newFormat);
  const [editKey, setEditKey] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ message: string; error: boolean }>();
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const formats = data?.adminProductFileFormats;
  const saved = formats?.items.find(item => formatKey(item) === editKey) ?? newFormat;
  const { confirmDiscard, discardGuard } = useDiscardConfirmation(
    draft.extension !== saved.extension || draft.action !== saved.action || draft.sourceUrl !== saved.sourceUrl
  );
  const close = () => {
    if (!pending.current) confirmDiscard(onClose);
  };
  const retry = () => void refetch().catch(() => {});
  const clearDraft = () => {
    setDraft(newFormat);
    setEditKey(null);
  };
  const run = async (change: () => Promise<unknown>, success: string, onSuccess?: () => void) => {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setFeedback(undefined);
    try {
      await change();
      onSuccess?.();
      try {
        await refetch();
        setFeedback({ message: success, error: false });
      } catch {
        setFeedback({ message: '변경은 반영됐지만 목록을 다시 불러오지 못했습니다.', error: true });
      }
    } catch (cause) {
      const invalid =
        CombinedGraphQLErrors.is(cause) && cause.errors.some(item => item.extensions?.code === 'BAD_USER_INPUT');
      setFeedback({
        message: invalid ? '확장자와 공개 공식 문서 주소를 확인해 주세요.' : '변경하지 못했습니다. 다시 시도해 주세요.',
        error: true,
      });
    } finally {
      pending.current = false;
      setBusy(false);
    }
  };
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!formats) return;
    void run(
      () => save({ variables: { input: { productId: formats.productId, ...draft } } }),
      '파일 형식을 저장했습니다.',
      clearDraft
    );
  };

  return (
    <>
      <AdminModal opened onClose={close} title="파일 형식 수정" maxWidth="max-w-2xl">
        <div className="space-y-4">
          {loading && !formats && <AdminLoadingState title="등록한 파일 형식을 불러오는 중입니다." />}
          {error && (
            <div role="alert" className="space-y-2 text-sm">
              <p>등록한 파일 형식을 불러오지 못했습니다.</p>
              <Button type="button" variant="base" color="secondary" onClick={retry} disabled={busy}>
                다시 시도
              </Button>
            </div>
          )}
          {!loading && !error && !formats && <AdminEmptyState title="상품을 찾을 수 없습니다." />}
          {formats && (
            <>
              <p className="text-sm text-muted-foreground">
                공식 문서에서 확인한 동작만 등록해 주세요. 공개 상품의 파일 형식 탐색에 이 주소가 표시됩니다.
              </p>
              {formats.items.length === 0 ? (
                <p className="text-sm text-muted-foreground">등록한 파일 형식이 없습니다.</p>
              ) : (
                <ul className="divide-y divide-border">
                  {formats.items.map(item => {
                    const label = actions.find(option => option.value === item.action)?.label;
                    const key = formatKey(item);
                    return (
                      <li key={key} className="flex flex-wrap items-center gap-2 py-2">
                        <span className="font-medium">
                          .{item.extension} · {label}
                        </span>
                        <a href={item.sourceUrl} className="min-w-0 text-sm underline wrap-anywhere">
                          {item.sourceUrl}
                        </a>
                        <Button
                          type="button"
                          size="sm"
                          variant="base"
                          color="secondary"
                          disabled={busy || !!error}
                          aria-label={`.${item.extension} ${label} 출처 수정`}
                          onClick={() => {
                            setEditKey(key);
                            setDraft({ extension: item.extension, action: item.action, sourceUrl: item.sourceUrl });
                            setFeedback(undefined);
                          }}
                        >
                          출처 수정
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="base"
                          color="secondary"
                          disabled={busy || !!error}
                          aria-label={`.${item.extension} ${label} 제거`}
                          onClick={() => {
                            void run(
                              () =>
                                remove({
                                  variables: {
                                    productId: formats.productId,
                                    extension: item.extension,
                                    action: item.action,
                                  },
                                }),
                              '파일 형식을 목록에서 지웠습니다.',
                              editKey === key ? clearDraft : undefined
                            );
                          }}
                        >
                          제거
                        </Button>
                      </li>
                    );
                  })}
                </ul>
              )}
              <form onSubmit={submit} className="space-y-3 border-t border-border pt-3">
                <fieldset disabled={busy || !!error} className="space-y-3">
                  <legend className="text-sm font-semibold">
                    {editKey ? '공식 문서 주소 수정' : '지원 동작 추가'}
                  </legend>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <AdminField label="파일 확장자" help="예: .pdf">
                      <AdminInput
                        required
                        maxLength={17}
                        value={draft.extension}
                        readOnly={!!editKey}
                        onChange={event => setDraft({ ...draft, extension: event.currentTarget.value })}
                      />
                    </AdminField>
                    <AdminField label="지원 동작">
                      <AdminSelect
                        value={draft.action}
                        disabled={!!editKey}
                        onChange={event => {
                          const action = actions.find(option => option.value === event.currentTarget.value);
                          if (action) setDraft({ ...draft, action: action.value });
                        }}
                      >
                        {actions.map(option => (
                          <option key={option.value} value={option.value}>
                            {option.label}
                          </option>
                        ))}
                      </AdminSelect>
                    </AdminField>
                  </div>
                  <AdminField label="공식 문서 주소">
                    <AdminInput
                      type="url"
                      required
                      maxLength={2048}
                      value={draft.sourceUrl}
                      onChange={event => setDraft({ ...draft, sourceUrl: event.currentTarget.value })}
                    />
                  </AdminField>
                  <AdminActions>
                    {editKey && (
                      <Button type="button" variant="base" color="secondary" onClick={clearDraft}>
                        수정 취소
                      </Button>
                    )}
                    <Button type="submit" variant="contained" color="primary" disabled={busy}>
                      {editKey ? '주소 저장' : '추가'}
                    </Button>
                  </AdminActions>
                </fieldset>
              </form>
            </>
          )}
          {feedback && (
            <p
              role={feedback.error ? 'alert' : 'status'}
              className={feedback.error ? 'text-sm text-destructive' : 'text-sm text-muted-foreground'}
            >
              {feedback.message}
            </p>
          )}
        </div>
      </AdminModal>
      {discardGuard}
    </>
  );
}

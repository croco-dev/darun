'use client';

import { gql } from '@apollo/client';
import { CombinedGraphQLErrors } from '@apollo/client/errors';
import { useApolloClient, useMutation, useQuery } from '@apollo/client/react';
import type { ProductFeatureArchiveTarget } from '@darun/products-feature';
import {
  FeatureScreenshotEditorOnAdminDocument,
  SetProductFeatureArchivedOnAdminDocument,
  TempProductBySlugOnProductFeatureTableDocument,
} from '@darun/provider-graphql';
import { Button } from '@darun/ui';
import { AdminActions, AdminModal, AdminTextarea } from '@darun/ui-admin';
import { notifications } from '@mantine/notifications';
import { useRef, useState } from 'react';

gql`
  mutation SetProductFeatureArchivedOnAdmin($input: SetProductFeatureArchivedInput!) {
    setProductFeatureArchived(input: $input) {
      feature {
        id
        archivedAt
        archiveNote
        revision
      }
    }
  }
`;

export function ProductFeatureArchiveDialog({
  target,
  onClose,
  onChanged,
}: {
  target: ProductFeatureArchiveTarget;
  onClose: () => void;
  onChanged: () => void;
}) {
  const client = useApolloClient();
  const { data, loading, error, refetch } = useQuery(FeatureScreenshotEditorOnAdminDocument, {
    variables: { featureId: target.id },
    fetchPolicy: 'network-only',
    skip: target.archived,
  });
  const [setArchived] = useMutation(SetProductFeatureArchivedOnAdminDocument);
  const [saving, setSaving] = useState(false);
  const [note, setNote] = useState('');
  const [failure, setFailure] = useState<string | null>(null);
  const [stale, setStale] = useState(false);
  const submitting = useRef(false);
  const archive = !target.archived;
  const editor = data?.adminFeatureScreenshotEditor;
  const ready = !archive || (!loading && !error && Boolean(editor));

  function close() {
    if (!submitting.current) onClose();
  }

  async function refreshFeatures() {
    client.cache.evict({ fieldName: 'feature', args: { id: target.id } });
    await client.refetchQueries({ include: [TempProductBySlugOnProductFeatureTableDocument] }).catch(() => undefined);
  }

  async function submit() {
    if (!ready || stale || submitting.current) return;
    submitting.current = true;
    setSaving(true);
    setFailure(null);
    try {
      const { data } = await setArchived({
        variables: {
          input: {
            featureId: target.id,
            productId: target.productId,
            archived: archive,
            expectedRevision: target.revision,
            note: archive ? note : undefined,
          },
        },
      });
      if (!data?.setProductFeatureArchived.feature) throw new Error('Missing feature');
    } catch (cause) {
      if (
        CombinedGraphQLErrors.is(cause) &&
        cause.errors.some(error => error.extensions?.code === 'product-feature/changed')
      ) {
        setStale(true);
        setFailure('다른 변경이 먼저 저장되었습니다. 창을 닫고 목록에서 기능을 다시 확인해 주세요.');
        await refreshFeatures();
      } else {
        setFailure(
          archive
            ? '기능을 보관하지 못했습니다. 다시 시도해 주세요.'
            : '기능을 복원하지 못했습니다. 다시 시도해 주세요.'
        );
      }
      submitting.current = false;
      setSaving(false);
      return;
    }
    await refreshFeatures();
    onChanged();
    notifications.show({ message: archive ? '기능을 보관했습니다.' : '기능을 복원했습니다.', color: 'teal' });
    onClose();
  }

  return (
    <AdminModal opened onClose={close} title={archive ? '기능 보관' : '기능 복원'}>
      <div className="space-y-3 text-sm text-dark-900">
        <p className="break-words font-semibold">{target.name}</p>
        {archive ? (
          <>
            <p>
              보관하면 공개 기능 목록과 새 소개 생성 근거에서 빠집니다. 보관 중에는 이 기능을 근거로 생성한 소개 후보를
              적용할 수 없습니다.
            </p>
            <p>
              현재 상품 소개에 이 기능이 언급되어 있다면{' '}
              <a className="underline" href="#product-edit-description" onClick={close}>
                소개 본문
              </a>
              에서 직접 확인하고 수정해 주세요.
            </p>
            {loading && <p role="status">연결된 화면을 확인하는 중입니다.</p>}
            {error && (
              <p role="alert" className="text-destructive">
                연결된 화면을 확인하지 못했습니다.{' '}
                <Button
                  variant="contained"
                  color="secondary"
                  type="button"
                  size="sm"
                  onClick={() => void refetch().catch(() => undefined)}
                >
                  다시 확인
                </Button>
              </p>
            )}
            {editor && (
              <p>
                연결한 상품 화면 {editor.selectedScreenshotIds.length}개와 기존 기능 이미지{' '}
                {editor.legacyScreenshots.length}개를 보관 후에도 유지합니다.
              </p>
            )}
            <label className="block">
              보관 메모 <span className="text-xs font-normal text-muted-foreground">선택</span>
              <AdminTextarea
                value={note}
                maxLength={500}
                disabled={saving || stale}
                onChange={event => setNote(event.target.value)}
              />
            </label>
          </>
        ) : (
          <p>기존 내용과 화면 연결을 복원합니다. 공개 중인 상품에서는 이 기능이 다시 표시됩니다.</p>
        )}
        {failure && (
          <p role="alert" className="text-destructive">
            {failure}
          </p>
        )}
        <AdminActions>
          <Button type="button" variant="contained" color="secondary" onClick={close} disabled={saving}>
            취소
          </Button>
          <Button
            type="button"
            variant="contained"
            color="primary"
            onClick={() => void submit()}
            disabled={saving || !ready || stale}
          >
            {saving ? '저장 중...' : archive ? '기능 보관' : '기능 복원'}
          </Button>
        </AdminActions>
      </div>
    </AdminModal>
  );
}

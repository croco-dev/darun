'use client';

import { gql } from '@apollo/client';
import { CombinedGraphQLErrors } from '@apollo/client/errors';
import { useMutation, useQuery } from '@apollo/client/react';
import {
  FeatureReleaseOnAdminDocument,
  SaveFeatureReleaseOnAdminDocument,
  type FeatureReleaseInput,
} from '@darun/provider-graphql';
import { Button } from '@darun/ui';
import {
  AdminActions,
  AdminCheckbox,
  AdminConfirmDialog,
  AdminErrorState,
  AdminField,
  AdminInput,
  AdminLoadingState,
  AdminModal,
  UnsavedChangesGuard,
} from '@darun/ui-admin';
import { useState } from 'react';

gql`
  query FeatureReleaseOnAdmin($featureId: ID!) {
    featureRelease(featureId: $featureId) {
      releasedOn
      summary
      summaryEn
      sourceUrl
      version
    }
  }
  mutation SaveFeatureReleaseOnAdmin($featureId: ID!, $input: FeatureReleaseInput, $expectedVersion: String) {
    saveFeatureRelease(featureId: $featureId, input: $input, expectedVersion: $expectedVersion)
  }
`;

export function FeatureReleaseDialog({
  feature,
  onClose,
}: {
  feature: { id: string; name: string };
  onClose: () => void;
}) {
  const { data, loading, error, refetch } = useQuery(FeatureReleaseOnAdminDocument, {
    variables: { featureId: feature.id },
    fetchPolicy: 'no-cache',
  });
  const [save, { loading: saving }] = useMutation(SaveFeatureReleaseOnAdminDocument);
  const [failure, setFailure] = useState<string | null>(null);
  const [confirmation, setConfirmation] = useState<'remove' | 'discard' | null>(null);
  const [dirty, setDirty] = useState(false);
  const release = data?.featureRelease;

  function close() {
    if (saving) return;
    if (dirty) setConfirmation('discard');
    else onClose();
  }

  async function submit(input: FeatureReleaseInput | null) {
    setFailure(null);
    try {
      const result = await save({
        variables: { featureId: feature.id, input, expectedVersion: release?.version ?? null },
      });
      if (result.data?.saveFeatureRelease) {
        onClose();
        return;
      }
      setFailure('출시 기록이 변경되었습니다. 닫고 다시 열어 확인해 주세요.');
    } catch (cause) {
      const invalid =
        CombinedGraphQLErrors.is(cause) && cause.errors.find(error => error.extensions?.code === 'BAD_USER_INPUT');
      setFailure(invalid ? invalid.message : '변경하지 못했습니다. 연결 상태를 확인하고 다시 시도해 주세요.');
    }
    setConfirmation(null);
  }

  return (
    <>
      <UnsavedChangesGuard unsaved={dirty} />
      <AdminModal opened title={`${feature.name} · 정식 출시`} onClose={close}>
        {loading ? (
          <AdminLoadingState />
        ) : error || !data ? (
          <AdminErrorState
            title="출시 정보를 불러오지 못했습니다."
            error={error}
            action={
              <Button type="button" onClick={() => void refetch()}>
                다시 시도
              </Button>
            }
          />
        ) : (
          <form
            onChange={() => setDirty(true)}
            onSubmit={event => {
              event.preventDefault();
              const form = new FormData(event.currentTarget);
              void submit({
                releasedOn: form.get('releasedOn') as string,
                summary: form.get('summary') as string,
                summaryEn: form.get('summaryEn') as string,
                sourceUrl: form.get('sourceUrl') as string,
                confirmed: form.has('confirmed'),
              });
            }}
          >
            <fieldset disabled={saving} className="flex min-w-0 flex-col gap-4">
              <AdminField label="정식 출시일" help="날짜가 불분명하면 등록하지 마세요. 예고와 제한 베타는 제외합니다.">
                <AdminInput type="date" required name="releasedOn" defaultValue={release?.releasedOn} />
              </AdminField>
              <AdminField label="달라진 점">
                <AdminInput required name="summary" maxLength={300} pattern=".*\S.*" defaultValue={release?.summary} />
              </AdminField>
              <AdminField label="달라진 점 (영어)" optional help="비워 두면 영어 목록에도 한국어 요약이 표시됩니다.">
                <AdminInput name="summaryEn" maxLength={300} defaultValue={release?.summaryEn ?? ''} />
              </AdminField>
              <AdminField label="공식 발표 주소">
                <AdminInput
                  required
                  name="sourceUrl"
                  type="url"
                  placeholder="https://"
                  pattern="https://.+"
                  maxLength={2048}
                  defaultValue={release?.sourceUrl}
                />
              </AdminField>
              <AdminCheckbox name="confirmed" required label="공식 발표에서 정식 출시와 날짜를 확인했습니다." />
              <AdminActions error={failure}>
                {release && (
                  <Button
                    type="button"
                    variant="text"
                    color="secondary"
                    className="mr-auto"
                    onClick={() => setConfirmation('remove')}
                  >
                    기록 삭제
                  </Button>
                )}
                <Button type="button" variant="text" color="secondary" onClick={close}>
                  취소
                </Button>
                <Button type="submit" variant="contained" color="primary">
                  {saving ? '처리 중…' : release ? '저장' : '추가'}
                </Button>
              </AdminActions>
            </fieldset>
          </form>
        )}
      </AdminModal>
      {confirmation === 'remove' && release && (
        <AdminConfirmDialog
          opened
          title={`${feature.name} 출시 기록을 삭제할까요?`}
          confirmLabel="삭제"
          pending={saving}
          onCancel={() => setConfirmation(null)}
          onConfirm={() => void submit(null)}
        >
          <p className="break-words">
            {release.releasedOn} · {release.summary}
          </p>
          {release.summaryEn && <p className="break-words">{release.summaryEn}</p>}
          <p className="break-all">{release.sourceUrl}</p>
          <p>출시 목록에서 이 기록이 사라집니다. 기능 자체는 삭제되지 않습니다.</p>
        </AdminConfirmDialog>
      )}
      {confirmation === 'discard' && (
        <AdminConfirmDialog
          opened
          title="저장하지 않고 닫을까요?"
          confirmLabel="변경 내용 버리기"
          cancelLabel="계속 수정"
          onCancel={() => setConfirmation(null)}
          onConfirm={onClose}
        >
          <p>{feature.name}의 출시 정보에 입력한 변경 내용이 사라집니다.</p>
        </AdminConfirmDialog>
      )}
    </>
  );
}

'use client';

import { gql } from '@apollo/client';
import { useMutation, useQuery } from '@apollo/client/react';
import {
  FeatureReleaseOnAdminDocument,
  SaveFeatureReleaseOnAdminDocument,
  type FeatureReleaseInput,
} from '@darun/provider-graphql';
import { Button } from '@darun/ui';
import { AdminField, AdminInput, AdminLoadingState, AdminModal } from '@darun/ui-admin';
import { useState } from 'react';

gql`
  query FeatureReleaseOnAdmin($featureId: ID!) {
    featureRelease(featureId: $featureId) {
      releasedOn
      summary
      sourceUrl
    }
  }
  mutation SaveFeatureReleaseOnAdmin($featureId: ID!, $input: FeatureReleaseInput) {
    saveFeatureRelease(featureId: $featureId, input: $input)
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
  const [failed, setFailed] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [today] = useState(() => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul' }).format(new Date()));
  const release = data?.featureRelease;

  function close() {
    if (!saving && (!dirty || window.confirm('저장하지 않은 내용을 버릴까요?'))) onClose();
  }

  async function submit(input: FeatureReleaseInput | null) {
    setFailed(false);
    try {
      const result = await save({ variables: { featureId: feature.id, input } });
      if (result.data?.saveFeatureRelease !== true) {
        setFailed(true);
        return;
      }
      onClose();
    } catch {
      setFailed(true);
    }
  }

  return (
    <AdminModal opened title={`${feature.name} · 정식 출시`} onClose={close}>
      {loading ? (
        <AdminLoadingState />
      ) : error || !data ? (
        <div role="alert">
          출시 정보를 불러오지 못했습니다.{' '}
          <Button type="button" onClick={() => void refetch()}>
            다시 시도
          </Button>
        </div>
      ) : (
        <form
          onChange={() => setDirty(true)}
          onSubmit={event => {
            event.preventDefault();
            const form = new FormData(event.currentTarget);
            void submit({
              releasedOn: form.get('releasedOn') as string,
              summary: form.get('summary') as string,
              sourceUrl: form.get('sourceUrl') as string,
              confirmed: form.has('confirmed'),
            });
          }}
        >
          <fieldset disabled={saving} className="flex min-w-0 flex-col gap-4">
            <AdminField label="정식 출시일" help="날짜가 불분명하면 등록하지 마세요. 예고와 제한 베타는 제외합니다.">
              <AdminInput type="date" required name="releasedOn" defaultValue={release?.releasedOn} max={today} />
            </AdminField>
            <AdminField label="달라진 점">
              <AdminInput required name="summary" maxLength={300} pattern=".*\S.*" defaultValue={release?.summary} />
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
            <label className="flex items-start gap-2 text-sm">
              <input className="mt-1" type="checkbox" name="confirmed" required />
              공식 발표에서 정식 출시와 날짜를 확인했습니다.
            </label>
            {failed && (
              <p role="alert" className="text-sm text-danger">
                변경하지 못했습니다. 날짜와 공식 발표 주소를 확인한 후 다시 시도해 주세요.
              </p>
            )}
            <div className="flex flex-wrap justify-end gap-2">
              {release && (
                <Button
                  type="button"
                  variant="text"
                  color="secondary"
                  className="mr-auto"
                  onClick={() => {
                    if (window.confirm('이 기능의 출시 기록을 삭제할까요?')) void submit(null);
                  }}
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
            </div>
          </fieldset>
        </form>
      )}
    </AdminModal>
  );
}

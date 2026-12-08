'use client';

import { gql } from '@apollo/client';
import { CombinedGraphQLErrors } from '@apollo/client/errors';
import { useMutation, useQuery } from '@apollo/client/react';
import {
  ManualAlternativeDescriptionForEditDocument,
  UpdateManualAlternativeDescriptionDocument,
} from '@darun/provider-graphql';
import { Button } from '@darun/ui';
import {
  AdminActions,
  AdminEmptyState,
  AdminErrorState,
  AdminField,
  AdminLoadingState,
  AdminModal,
  AdminTextarea,
} from '@darun/ui-admin';
import { notifications } from '@mantine/notifications';
import { useRef, useState } from 'react';

gql`
  query ManualAlternativeDescriptionForEdit($slug: String!, $alternativeProductId: ID!) {
    tempProductBySlug(slug: $slug) {
      id
      manualAlternativeDescription(alternativeProductId: $alternativeProductId) {
        id
        version
        reasonKo
        differenceKo
        reasonEn
        differenceEn
      }
    }
  }

  mutation UpdateManualAlternativeDescription($slug: String!, $input: UpdateManualAlternativeDescriptionInput!) {
    updateManualAlternativeDescription(slug: $slug, input: $input)
  }
`;

const fields = [
  ['reasonKo', '추천 이유 (한국어)'],
  ['differenceKo', '차이점 (한국어)'],
  ['reasonEn', '추천 이유 (영어)'],
  ['differenceEn', '차이점 (영어)'],
] as const;

type Props = {
  slug: string;
  alternative: { id: string; name: string };
  onClose: () => void;
};

export function EditManualAlternativeDescription({ slug, alternative, onClose }: Props) {
  const { data, loading, error, refetch } = useQuery(ManualAlternativeDescriptionForEditDocument, {
    variables: { slug, alternativeProductId: alternative.id },
    fetchPolicy: 'network-only',
  });
  const [updateDescription] = useMutation(UpdateManualAlternativeDescriptionDocument);
  const description = data?.tempProductBySlug?.manualAlternativeDescription;
  const [draft, setDraft] = useState<typeof description>();
  const current = draft ?? description;
  const [saveError, setSaveError] = useState<string>();
  const [pending, setPending] = useState(false);
  const saving = useRef(false);
  const close = () => {
    if (!saving.current) onClose();
  };

  async function save() {
    if (!current || saving.current) return;
    saving.current = true;
    setPending(true);
    setSaveError(undefined);
    try {
      const { id, version, reasonKo, differenceKo, reasonEn, differenceEn } = current;
      const result = await updateDescription({
        variables: {
          slug,
          input: { relationId: id, expectedVersion: version, reasonKo, differenceKo, reasonEn, differenceEn },
        },
      });
      if (result.data?.updateManualAlternativeDescription !== true) throw new Error('Missing save confirmation');
      await refetch().catch(() => {});
      notifications.show({ message: '대안 설명을 저장했습니다.', color: 'teal' });
      onClose();
    } catch (error) {
      const domainError = CombinedGraphQLErrors.is(error)
        ? error.errors.find(item =>
            ['alternative-product/conflict', 'alternative-product/invalid-args'].includes(String(item.extensions?.code))
          )
        : undefined;
      setSaveError(domainError?.message ?? '대안 설명을 저장하지 못했습니다. 다시 시도해 주세요.');
    } finally {
      saving.current = false;
      setPending(false);
    }
  }

  return (
    <AdminModal opened onClose={close} title={`${alternative.name} 대안 설명`}>
      {loading ? (
        <AdminLoadingState title="대안 설명을 불러오는 중..." />
      ) : error ? (
        <AdminErrorState
          error={error}
          action={
            <Button variant="contained" color="secondary" onClick={() => void refetch().catch(() => {})}>
              다시 시도
            </Button>
          }
        />
      ) : current ? (
        <form
          className="flex flex-col gap-4"
          onSubmit={event => {
            event.preventDefault();
            void save();
          }}
        >
          <p className="text-sm text-dark-700">
            대안 카드에 공개됩니다. 각 항목은 500자까지 입력할 수 있으며 비워 두면 표시되지 않습니다.
          </p>
          <div className="grid min-w-0 gap-4 sm:grid-cols-2">
            {fields.map(([field, label]) => (
              <AdminField key={field} label={label}>
                <AdminTextarea
                  rows={2}
                  value={current[field] ?? ''}
                  disabled={pending}
                  onChange={event => setDraft({ ...current, [field]: event.target.value })}
                />
              </AdminField>
            ))}
          </div>
          {saveError && (
            <p role="alert" className="text-sm text-cherry-700">
              {saveError}
            </p>
          )}
          <AdminActions>
            <Button type="button" variant="contained" color="secondary" disabled={pending} onClick={close}>
              취소
            </Button>
            <Button type="submit" variant="contained" color="primary" disabled={pending}>
              {pending ? '저장 중...' : '설명 저장'}
            </Button>
          </AdminActions>
        </form>
      ) : (
        <AdminEmptyState title="수동 대안으로 연결된 상품이 아닙니다." />
      )}
    </AdminModal>
  );
}

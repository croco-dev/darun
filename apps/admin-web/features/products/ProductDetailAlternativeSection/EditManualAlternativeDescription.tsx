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
  useDiscardConfirmation,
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
        migration {
          exportFormat
          importFormat
          omissions
          exportFormatEn
          importFormatEn
          omissionsEn
          sourceUrl
          checkedOn
        }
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

const migrationFields = [
  ['exportFormat', '내보내기 형식', 'text'],
  ['exportFormatEn', '내보내기 형식 (영어)', 'text'],
  ['importFormat', '가져오기 형식', 'text'],
  ['importFormatEn', '가져오기 형식 (영어)', 'text'],
  ['omissions', '빠지는 데이터', 'text'],
  ['omissionsEn', '빠지는 데이터 (영어)', 'text'],
  ['sourceUrl', '공식 자료 주소 (HTTPS)', 'url'],
  ['checkedOn', '확인일 (한국 기준 오늘까지)', 'date'],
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
  const [englishConfirmed, setEnglishConfirmed] = useState(false);
  const original = description?.migration;
  const edited = current?.migration;
  const needsConfirmation = Boolean(
    original &&
    edited &&
    [edited.exportFormatEn, edited.importFormatEn, edited.omissionsEn].some(value => value?.trim()) &&
    (['exportFormat', 'importFormat', 'omissions', 'sourceUrl', 'checkedOn'] as const).some(
      key => original[key] !== edited[key]
    )
  );
  const { confirmDiscard, discardGuard } = useDiscardConfirmation(
    fields.some(([field]) => (current?.[field] ?? '') !== (description?.[field] ?? '')) ||
      migrationFields.some(([field]) => (edited?.[field] ?? '') !== (original?.[field] ?? ''))
  );
  const saving = useRef(false);
  const close = () => {
    if (!saving.current) confirmDiscard(onClose);
  };

  async function save() {
    if (!current || saving.current || (needsConfirmation && !englishConfirmed)) return;
    saving.current = true;
    setPending(true);
    setSaveError(undefined);
    try {
      const { id, version, reasonKo, differenceKo, reasonEn, differenceEn } = current;
      const details = current.migration;
      const migration =
        details &&
        [
          details.exportFormat,
          details.importFormat,
          details.omissions,
          details.sourceUrl,
          details.checkedOn,
          details.exportFormatEn,
          details.importFormatEn,
          details.omissionsEn,
        ].some(value => value?.trim())
          ? {
              exportFormat: details.exportFormat,
              importFormat: details.importFormat,
              omissions: details.omissions,
              exportFormatEn: details.exportFormatEn,
              importFormatEn: details.importFormatEn,
              omissionsEn: details.omissionsEn,
              sourceUrl: details.sourceUrl,
              checkedOn: details.checkedOn,
            }
          : null;
      const result = await updateDescription({
        variables: {
          slug,
          input: {
            relationId: id,
            expectedVersion: version,
            reasonKo,
            differenceKo,
            reasonEn,
            differenceEn,
            migration,
          },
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
    <>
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
            <fieldset className="grid min-w-0 gap-3 sm:grid-cols-2" disabled={pending}>
              <legend className="mb-2 font-semibold">데이터 이전 대상: {alternative.name}</legend>
              <p className="text-sm text-dark-700 sm:col-span-2">
                공식 자료로 확인한 내용만 입력하세요. 한국어 세 항목과 주소, 확인일은 필수입니다. 영어는 세 항목을 함께
                입력하세요. 모든 칸을 비우면 이전 정보가 삭제됩니다.
              </p>
              {migrationFields.map(([name, label, type]) => (
                <label key={name} className="flex min-w-0 flex-col gap-1 text-sm">
                  {label}
                  <input
                    className="min-w-0 rounded-lg border border-dark-300 px-3 py-2"
                    type={type}
                    name={name}
                    value={current.migration?.[name] ?? ''}
                    onChange={event => {
                      setEnglishConfirmed(false);
                      setDraft({
                        ...current,
                        migration: {
                          ...(current.migration ?? {
                            exportFormat: '',
                            importFormat: '',
                            omissions: '',
                            exportFormatEn: null,
                            importFormatEn: null,
                            omissionsEn: null,
                            sourceUrl: '',
                            checkedOn: '',
                          }),
                          [name]: event.target.value,
                        },
                      });
                    }}
                  />
                </label>
              ))}
              {needsConfirmation && (
                <label className="flex items-start gap-2 text-sm sm:col-span-2">
                  <input
                    type="checkbox"
                    checked={englishConfirmed}
                    onChange={event => setEnglishConfirmed(event.target.checked)}
                  />
                  <span>
                    변경한 이전 정보와 영어 내용이 일치하는지 확인했습니다. 확인하지 못했다면 영어 세 항목을 비워
                    주세요.
                  </span>
                </label>
              )}
            </fieldset>
            {saveError && (
              <p role="alert" className="text-sm text-cherry-700">
                {saveError}
              </p>
            )}
            <AdminActions>
              <Button type="button" variant="contained" color="secondary" disabled={pending} onClick={close}>
                취소
              </Button>
              <Button
                type="submit"
                variant="contained"
                color="primary"
                disabled={pending || (needsConfirmation && !englishConfirmed)}
              >
                {pending ? '저장 중...' : '설명 저장'}
              </Button>
            </AdminActions>
          </form>
        ) : (
          <AdminEmptyState title="수동 대안으로 연결된 상품이 아닙니다." />
        )}
      </AdminModal>
      {discardGuard}
    </>
  );
}

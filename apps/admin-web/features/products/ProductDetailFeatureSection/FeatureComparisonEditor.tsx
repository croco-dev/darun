'use client';

import { gql } from '@apollo/client';
import { CombinedGraphQLErrors } from '@apollo/client/errors';
import { useApolloClient, useMutation, useQuery } from '@apollo/client/react';
import {
  AdminComparisonCriteriaDocument,
  AdminCreateComparisonCriterionDocument,
  AdminFeatureComparisonLinkDocument,
  AdminSetFeatureComparisonLinkDocument,
  AdminUpdateComparisonCriterionDocument,
  TempProductBySlugOnProductFeatureTableDocument,
  type ComparisonCriterionTextInput,
} from '@darun/provider-graphql';
import { Button } from '@darun/ui';
import { AdminActions, AdminModal, AdminTextarea } from '@darun/ui-admin';
import { notifications } from '@mantine/notifications';
import { useState, type FormEvent } from 'react';

gql`
  query AdminComparisonCriteria {
    adminComparisonCriteria {
      id
      version
      labelKo
      labelEn
      definitionKo
      definitionEn
    }
  }

  mutation AdminCreateComparisonCriterion($input: ComparisonCriterionTextInput!) {
    adminCreateComparisonCriterion(input: $input) {
      id
    }
  }

  mutation AdminUpdateComparisonCriterion($id: ID!, $expectedVersion: Int!, $input: ComparisonCriterionTextInput!) {
    adminUpdateComparisonCriterion(id: $id, expectedVersion: $expectedVersion, input: $input) {
      id
    }
  }

  query AdminFeatureComparisonLink($productId: ID!, $featureId: ID!) {
    adminFeatureComparisonLink(productId: $productId, featureId: $featureId) {
      criterionId
      version
    }
  }

  mutation AdminSetFeatureComparisonLink($input: SetFeatureComparisonLinkInput!) {
    adminSetFeatureComparisonLink(input: $input) {
      criterionId
      version
    }
  }
`;

const controlClass = 'w-full rounded border border-dark-200 bg-white px-3 py-2 text-sm';

export type FeatureComparisonTarget = { id: string; productId: string; name: string; revision: number };

function hasErrorCode(error: unknown, code: string) {
  return CombinedGraphQLErrors.is(error) && error.errors.some(item => item.extensions?.code === code);
}

export function ComparisonDictionaryDialog({ onClose }: { onClose: () => void }) {
  const { data, loading, error, refetch } = useQuery(AdminComparisonCriteriaDocument, { fetchPolicy: 'network-only' });
  const [createCriterion] = useMutation(AdminCreateComparisonCriterionDocument);
  const [updateCriterion] = useMutation(AdminUpdateComparisonCriterionDocument);
  const [selectedId, setSelectedId] = useState('');
  const [failure, setFailure] = useState('');
  const [saving, setSaving] = useState(false);
  const selected = data?.adminComparisonCriteria.find(criterion => criterion.id === selectedId);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    const data = new FormData(event.currentTarget);
    const text = (name: keyof ComparisonCriterionTextInput) => {
      const value = data.get(name);
      return typeof value === 'string' ? value : '';
    };
    const input: ComparisonCriterionTextInput = {
      labelKo: text('labelKo'),
      labelEn: text('labelEn'),
      definitionKo: text('definitionKo'),
      definitionEn: text('definitionEn'),
    };

    if (Object.values(input).some(value => !value.trim())) {
      setFailure('이름과 정의를 모두 입력해 주세요. 공백만 넣을 수는 없습니다.');
      return;
    }

    setFailure('');
    setSaving(true);
    try {
      const saved = selected
        ? (await updateCriterion({ variables: { id: selected.id, expectedVersion: selected.version, input } })).data
            ?.adminUpdateComparisonCriterion
        : (await createCriterion({ variables: { input } })).data?.adminCreateComparisonCriterion;
      if (!saved) throw new Error('Missing comparison criterion');
    } catch (cause) {
      setFailure(
        hasErrorCode(cause, 'product-comparison/changed')
          ? '다른 변경이 먼저 저장되었습니다. 입력을 확인한 뒤 창을 다시 열어 주세요.'
          : hasErrorCode(cause, 'product-comparison/invalid-criterion')
            ? '이름은 100자, 정의는 500자까지 입력해 주세요.'
            : '비교 기준을 저장하지 못했습니다. 입력을 확인하고 다시 시도해 주세요.'
      );
      setSaving(false);
      return;
    }
    notifications.show({ color: 'teal', message: '비교 기준을 저장했습니다.' });
    onClose();
  }

  return (
    <AdminModal opened onClose={() => !saving && onClose()} title="비교 기준 사전">
      {loading && <p role="status">비교 기준을 불러오는 중입니다.</p>}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          비교 기준을 불러오지 못했습니다.{' '}
          <button type="button" className="underline" onClick={() => void refetch().catch(() => undefined)}>
            다시 시도
          </button>
        </p>
      )}
      {data && !error && (
        <div className="space-y-4">
          <label className="block space-y-1">
            <span>편집할 기준</span>
            <select
              className={controlClass}
              value={selectedId}
              disabled={saving}
              onChange={event => {
                setSelectedId(event.target.value);
                setFailure('');
              }}
            >
              <option value="">새 비교 기준</option>
              {data.adminComparisonCriteria.map(criterion => (
                <option key={criterion.id} value={criterion.id}>
                  {criterion.labelKo} · {criterion.labelEn}
                </option>
              ))}
            </select>
          </label>
          <form key={selectedId} onSubmit={event => void save(event)}>
            <fieldset disabled={saving} className="space-y-3">
              <label className="block space-y-1">
                <span>한국어 이름</span>
                <input
                  className={controlClass}
                  name="labelKo"
                  required

                  defaultValue={selected?.labelKo}
                />
              </label>
              <label className="block space-y-1">
                <span>영어 이름</span>
                <input
                  className={controlClass}
                  name="labelEn"
                  required

                  defaultValue={selected?.labelEn}
                />
              </label>
              <label className="block space-y-1">
                <span>한국어 정의</span>
                <AdminTextarea name="definitionKo" required defaultValue={selected?.definitionKo} />
              </label>
              <label className="block space-y-1">
                <span>영어 정의</span>
                <AdminTextarea name="definitionEn" required defaultValue={selected?.definitionEn} />
              </label>
            </fieldset>
            {failure && (
              <p role="alert" className="mt-2 text-sm text-destructive">
                {failure}
              </p>
            )}
            <AdminActions>
              <Button type="button" variant="contained" color="secondary" onClick={onClose} disabled={saving}>
                취소
              </Button>
              <Button type="submit" variant="contained" color="primary" disabled={saving}>
                {saving ? '저장 중...' : '저장'}
              </Button>
            </AdminActions>
          </form>
        </div>
      )}
    </AdminModal>
  );
}

export function FeatureComparisonLinkDialog({
  target,
  onClose,
}: {
  target: FeatureComparisonTarget;
  onClose: () => void;
}) {
  const client = useApolloClient();
  const criteriaQuery = useQuery(AdminComparisonCriteriaDocument, { fetchPolicy: 'network-only' });
  const linkQuery = useQuery(AdminFeatureComparisonLinkDocument, {
    variables: { productId: target.productId, featureId: target.id },
    fetchPolicy: 'network-only',
  });
  const [setLink] = useMutation(AdminSetFeatureComparisonLinkDocument);
  const [draftId, setDraftId] = useState<string>();
  const [failure, setFailure] = useState('');
  const [stale, setStale] = useState(false);
  const [saving, setSaving] = useState(false);
  const link = linkQuery.data?.adminFeatureComparisonLink;
  const criteria = criteriaQuery.data?.adminComparisonCriteria;
  const selectedId = draftId ?? link?.criterionId ?? '';
  const selected = criteria?.find(criterion => criterion.id === selectedId);
  const error = criteriaQuery.error || linkQuery.error;
  const loading = criteriaQuery.loading || linkQuery.loading;

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!link || saving || stale || (selectedId && !selected)) return;
    setFailure('');
    setSaving(true);
    try {
      const { data } = await setLink({
        variables: {
          input: {
            productId: target.productId,
            featureId: target.id,
            expectedFeatureRevision: target.revision,
            expectedVersion: link.version,
            criterionId: selectedId || null,
            expectedCriterionVersion: selected?.version ?? null,
          },
        },
      });
      if (!data?.adminSetFeatureComparisonLink) throw new Error('Missing comparison link');
    } catch (cause) {
      const conflict = hasErrorCode(cause, 'product-comparison/changed');
      setStale(conflict);
      if (conflict) {
        void client
          .refetchQueries({ include: [TempProductBySlugOnProductFeatureTableDocument] })
          .catch(() => undefined);
      }
      setFailure(
        conflict
          ? '다른 변경이 먼저 저장되었습니다. 창을 닫고 최신 기능 정보를 확인해 주세요.'
          : '비교 기준 연결을 저장하지 못했습니다. 다시 시도해 주세요.'
      );
      setSaving(false);
      return;
    }
    notifications.show({
      color: 'teal',
      message: selectedId ? '비교 기준을 연결했습니다.' : '비교 기준 연결을 해제했습니다.',
    });
    onClose();
  }

  return (
    <AdminModal opened onClose={() => !saving && onClose()} title="비교 기준 연결">
      <div className="space-y-3 text-sm">
        <p className="break-words font-semibold">{target.name}</p>
        {loading && <p role="status">현재 연결을 불러오는 중입니다.</p>}
        {error && (
          <p role="alert" className="text-destructive">
            현재 연결을 불러오지 못했습니다.{' '}
            <button
              type="button"
              className="underline"
              onClick={() => void Promise.allSettled([criteriaQuery.refetch(), linkQuery.refetch()])}
            >
              다시 시도
            </button>
          </p>
        )}
        {link && criteria && !error && (
          <form onSubmit={event => void save(event)}>
            <label className="block space-y-1">
              <span>비교 기준</span>
              <select
                className={controlClass}
                value={selectedId}
                disabled={saving || stale}
                onChange={event => setDraftId(event.target.value)}
              >
                <option value="">연결 없음</option>
                {criteria.map(criterion => (
                  <option key={criterion.id} value={criterion.id}>
                    {criterion.labelKo} · {criterion.labelEn}
                  </option>
                ))}
              </select>
            </label>
            {selected && <p className="mt-2 break-words text-dark-600">{selected.definitionKo}</p>}
            {!criteria.length && <p className="mt-2 text-dark-600">비교 기준 사전에서 기준을 먼저 추가해 주세요.</p>}
            {failure && (
              <p role="alert" className="mt-2 text-destructive">
                {failure}
              </p>
            )}
            <AdminActions>
              <Button type="button" variant="contained" color="secondary" onClick={onClose} disabled={saving}>
                취소
              </Button>
              <Button
                type="submit"
                variant="contained"
                color="primary"
                disabled={
                  saving || stale || selectedId === (link.criterionId ?? '') || Boolean(selectedId && !selected)
                }
              >
                {saving ? '저장 중...' : '저장'}
              </Button>
            </AdminActions>
          </form>
        )}
      </div>
    </AdminModal>
  );
}

'use client';

import { gql } from '@apollo/client';
import { CombinedGraphQLErrors } from '@apollo/client/errors';
import { useApolloClient, useMutation, useQuery } from '@apollo/client/react';
import {
  AdminProductCategorySelectionOnProductDetailCategorySectionDocument,
  UpdateProductCategoriesOnProductDetailCategorySectionDocument,
} from '@darun/provider-graphql';
import { Button } from '@darun/ui';
import {
  AdminEmptyState,
  AdminErrorState,
  AdminLoadingState,
  AdminPanel,
  AdminSectionBody,
  AdminSectionHeader,
} from '@darun/ui-admin';
import { useEffect, useRef, useState } from 'react';
import { refreshProductAlternativeManagement } from './ProductDetailAlternativeSection/refreshProductAlternativeManagement';

gql`
  query AdminProductCategorySelectionOnProductDetailCategorySection($slug: String!) {
    adminProductCategorySelection(slug: $slug) {
      productId
      categoryIds
      categories {
        id
        slug
        labelKo
      }
    }
  }

  mutation UpdateProductCategoriesOnProductDetailCategorySection(
    $productId: ID!
    $categoryIds: [ID!]!
    $expectedCategoryIds: [ID!]!
  ) {
    updateProductCategories(productId: $productId, categoryIds: $categoryIds, expectedCategoryIds: $expectedCategoryIds)
  }
`;

type CategoryDraft = {
  productId: string;
  expectedCategoryIds: string[];
  categoryIds: Set<string>;
};

export function ProductDetailCategorySection({ slug }: { readonly slug: string }) {
  const client = useApolloClient();
  const variables = { slug };
  const query = AdminProductCategorySelectionOnProductDetailCategorySectionDocument;
  const { data, loading, error, refetch } = useQuery(query, {
    variables,
    fetchPolicy: 'network-only',
  });
  const [updateCategories] = useMutation(UpdateProductCategoriesOnProductDetailCategorySectionDocument);
  const [draft, setDraft] = useState<CategoryDraft | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [conflict, setConflict] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [saved, setSaved] = useState(false);
  const editAction = useRef<HTMLDivElement>(null);
  const retryAction = useRef<HTMLDivElement>(null);
  const categoryFields = useRef<HTMLFieldSetElement>(null);
  const currentHeading = useRef<HTMLParagraphElement>(null);
  const restoreFocus = useRef(false);
  const editing = draft !== null;
  useEffect(() => {
    if (editing) {
      categoryFields.current?.focus();
      restoreFocus.current = true;
    } else if (restoreFocus.current) {
      const editButton = editAction.current?.querySelector<HTMLButtonElement>('button:not(:disabled)');
      const retryButton = retryAction.current?.querySelector<HTMLButtonElement>('button:not(:disabled)');
      (editButton ?? retryButton)?.focus();
      restoreFocus.current = false;
    }
  }, [editing]);
  const selection = data?.adminProductCategorySelection;
  const current = new Set(selection?.categoryIds);
  const draftIds = draft?.categoryIds;
  const categories = selection?.categories ?? [];
  const byId = new Map(categories.map(category => [category.id, category]));
  const missing = [...(draftIds ?? [])].filter(id => !byId.has(id));
  const label = (id: string) => byId.get(id)?.labelKo ?? `선택할 수 없는 카테고리 (${id})`;
  const changed = draftIds && (draftIds.size !== current.size || [...draftIds].some(id => !current.has(id)));
  const canSave =
    draft?.productId === selection?.productId &&
    changed &&
    missing.length === 0 &&
    !conflict &&
    !refreshing &&
    !loading &&
    !error &&
    !saving;

  function toggle(id: string, checked: boolean) {
    if (!draft) return;
    const categoryIds = new Set(draft.categoryIds);
    if (checked) categoryIds.add(id);
    else categoryIds.delete(id);
    setDraft({ ...draft, categoryIds });
  }

  async function refreshSelection() {
    if (refreshing) return;
    setRefreshing(true);
    try {
      const result = await refetch();
      const latest = result.data?.adminProductCategorySelection;
      if (result.error || (draft && latest?.productId !== draft.productId)) {
        throw new Error('Missing current category selection');
      }
      if (draft && latest) setDraft({ ...draft, expectedCategoryIds: latest.categoryIds });
      setConflict(false);
      setSaveError('');
      currentHeading.current?.focus();
    } catch {
      setSaveError('최신 카테고리를 불러오지 못했습니다. 다시 시도해 주세요.');
    } finally {
      setRefreshing(false);
    }
  }

  async function save() {
    if (!draft || !canSave) return;
    setSaveError('');
    setSaving(true);
    try {
      const { data: result } = await updateCategories({
        variables: {
          productId: draft.productId,
          categoryIds: [...draft.categoryIds],
          expectedCategoryIds: draft.expectedCategoryIds,
        },
        update: (cache, { data }) => {
          if (data) {
            cache.updateQuery({ query, variables }, previous =>
              previous?.adminProductCategorySelection?.productId === draft.productId
                ? {
                    adminProductCategorySelection: {
                      ...previous.adminProductCategorySelection,
                      categoryIds: data.updateProductCategories,
                    },
                  }
                : previous
            );
          }
        },
      });
      if (!result) throw new Error('Missing category update result');
      setDraft(null);
      setSaved(true);
      void refreshProductAlternativeManagement(client, slug).catch(() => {});
    } catch (cause) {
      const hasCode = (code: string) =>
        CombinedGraphQLErrors.is(cause) && cause.errors.some(item => item.extensions?.code === code);
      if (hasCode('product/category-selection-conflict')) {
        setConflict(true);
        setSaveError('다른 편집에서 카테고리가 변경됐습니다. 최신 목록과 선택한 내용을 확인해 주세요.');
      } else if (hasCode('product/category-not-found')) {
        setSaveError('선택한 카테고리를 찾을 수 없습니다. 목록을 확인하고 다시 선택해 주세요.');
        await refetch().catch(() => undefined);
      } else {
        setSaveError('카테고리를 저장하지 못했습니다. 선택한 내용을 확인하고 다시 시도해 주세요.');
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <AdminPanel>
      <AdminSectionHeader
        title="카테고리"
        rightSide={
          !draft && (
            <div ref={editAction}>
              <Button
                type="button"
                variant="contained"
                color="secondary"
                size="sm"
                disabled={loading || refreshing || !!error || !selection}
                onClick={() => {
                  if (!selection) return;
                  setDraft({
                    productId: selection.productId,
                    expectedCategoryIds: selection.categoryIds,
                    categoryIds: current,
                  });
                  setSaved(false);
                  if (!conflict) setSaveError('');
                }}
              >
                카테고리 편집
              </Button>
            </div>
          )
        }
      />
      <AdminSectionBody>
        <div className="space-y-4">
          {error && (!conflict || !draft) && (
            <AdminErrorState
              error={error}
              action={
                <div ref={retryAction}>
                  <Button
                    variant="contained"
                    color="secondary"
                    type="button"
                    size="sm"
                    disabled={refreshing}
                    onClick={() => {
                      if (conflict) void refreshSelection();
                      else void refetch().catch(() => undefined);
                    }}
                  >
                    다시 시도
                  </Button>
                </div>
              }
            />
          )}
          {loading && <AdminLoadingState title="카테고리를 불러오는 중..." />}
          {!selection && !loading && !error && <AdminEmptyState title="상품을 찾을 수 없습니다." />}
          {selection && (
            <div className="space-y-2">
              <p ref={currentHeading} tabIndex={-1} className="text-sm font-medium">
                {conflict ? '마지막으로 확인한 카테고리' : '현재 연결된 카테고리'}
              </p>
              {current.size ? (
                <ul className="flex flex-wrap gap-x-4 gap-y-2 text-sm">
                  {[...current].map(id => {
                    const category = byId.get(id);
                    return (
                      <li key={id} className="break-all">
                        {category ? (
                          <a
                            className="underline underline-offset-4"
                            href={`https://darun.io/ko/categories/${encodeURIComponent(category.slug)}`}
                          >
                            {category.labelKo}
                          </a>
                        ) : (
                          label(id)
                        )}
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p className="text-sm text-dark-500">연결된 카테고리가 없습니다.</p>
              )}
            </div>
          )}
          {draftIds && (
            <form
              className="space-y-3"
              onSubmit={event => {
                event.preventDefault();
                void save();
              }}
            >
              <fieldset
                ref={categoryFields}
                tabIndex={-1}
                className="space-y-2"
                disabled={saving || refreshing || loading || !!error}
              >
                <legend className="text-sm font-medium">카테고리 선택</legend>
                <div className="grid max-w-lg gap-2 sm:grid-cols-2">
                  {categories.map(category => (
                    <label key={category.id} className="flex items-start gap-2 text-sm">
                      <input
                        type="checkbox"
                        className="shrink-0"
                        checked={draftIds.has(category.id)}
                        onChange={event => toggle(category.id, event.target.checked)}
                      />
                      <span className="min-w-0 [overflow-wrap:anywhere]">{category.labelKo}</span>
                    </label>
                  ))}
                  {missing.map(id => (
                    <label key={id} className="flex items-start gap-2 break-all text-sm">
                      <input type="checkbox" checked onChange={() => toggle(id, false)} />
                      {label(id)}
                    </label>
                  ))}
                </div>
                {categories.length === 0 && <p className="text-sm text-dark-500">선택 가능한 카테고리가 없습니다.</p>}
              </fieldset>
              <div className="space-y-1 text-sm">
                <p className="font-medium">저장 후 카테고리</p>
                <p className="break-words">
                  {draftIds.size ? [...draftIds].map(label).join(', ') : '연결된 카테고리 없음'}
                </p>
              </div>
              {missing.length > 0 && (
                <output className="block text-sm">선택할 수 없는 카테고리를 해제해 주세요.</output>
              )}
              {saveError && (
                <p className="text-sm text-destructive" role="alert">
                  {saveError}
                </p>
              )}
              <div className="flex flex-wrap gap-2">
                {conflict && (
                  <Button
                    variant="contained"
                    color="secondary"
                    type="button"
                    size="sm"
                    disabled={saving || refreshing}
                    onClick={() => void refreshSelection()}
                  >
                    {refreshing ? '불러오는 중…' : '최신 카테고리 불러오기'}
                  </Button>
                )}
                <Button type="submit" variant="contained" color="primary" size="sm" disabled={!canSave}>
                  {saving ? '저장 중…' : '카테고리 저장'}
                </Button>
                <Button
                  type="button"
                  variant="base"
                  color="secondary"
                  size="sm"
                  disabled={saving || refreshing}
                  onClick={() => setDraft(null)}
                >
                  취소
                </Button>
              </div>
            </form>
          )}
          {saved && <output className="block text-sm">카테고리를 저장했습니다.</output>}
        </div>
      </AdminSectionBody>
    </AdminPanel>
  );
}

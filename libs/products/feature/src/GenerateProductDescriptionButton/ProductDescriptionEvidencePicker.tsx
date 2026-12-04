'use client';

import { gql } from '@apollo/client';
import { useQuery } from '@apollo/client/react';
import { GetProductDescriptionEvidenceOptionsDocument } from '@darun/provider-graphql';
import { Button } from '@darun/ui';
import { AdminModal } from '@darun/ui-admin';
import { useState } from 'react';

gql(`
  query GetProductDescriptionEvidenceOptions($slug: String!) {
    productDescriptionEvidenceOptions(slug: $slug) {
      kind
      limit
      options {
        id
        label
        includedByDefault
        evidence {
          title url displayText alt platform screenType description stepCount stepCaptions hostname snippet
        }
      }
    }
  }
`);

const kindLabels: Record<string, string> = {
  link: '외부 링크',
  screenshot: '스크린샷',
  flow: '플로',
  research: '조사 출처',
};

export function ProductDescriptionEvidencePicker({
  slug,
  submitting,
  onClose,
  onSubmit,
}: {
  slug: string;
  submitting: boolean;
  onClose: () => void;
  onSubmit: (ids: string[]) => void;
}) {
  const { data, error, loading, refetch } = useQuery(GetProductDescriptionEvidenceOptionsDocument, {
    variables: { slug },
    fetchPolicy: 'no-cache',
    notifyOnNetworkStatusChange: true,
  });
  const [selection, setSelection] = useState<string[] | null>(null);
  const groups = data?.productDescriptionEvidenceOptions;
  const options = groups?.flatMap(group => group.options) ?? [];
  const ids = selection ?? options.filter(option => option.includedByDefault).map(option => option.id);
  const selected = new Set(ids);
  const available = new Set(options.filter(option => option.evidence).map(option => option.id));
  const unavailable = ids.filter(id => !available.has(id));

  const toggle = (id: string) => {
    setSelection(selected.has(id) ? ids.filter(value => value !== id) : [...ids, id]);
  };

  return (
    <AdminModal
      opened
      onClose={() => {
        if (!submitting) onClose();
      }}
      title="AI 소개에 사용할 근거"
      maxWidth="max-w-3xl"
    >
      <form
        className="min-w-0 space-y-4"
        onSubmit={event => {
          event.preventDefault();
          if (!groups || loading || error || submitting || unavailable.length) return;
          setSelection(ids);
          onSubmit(ids);
        }}
      >
        <p className="text-sm text-dark-600">
          기본 상품 정보, 기능, 태그는 항상 사용합니다. 아래에서 이번 생성에 보낼 추가 자료를 고르세요.
        </p>
        {loading && <p role="status">저장된 근거를 불러오는 중입니다.</p>}
        {error && (
          <p role="alert" className="text-sm text-destructive">
            소개 근거를 불러오지 못했습니다. 다시 조회해 주세요.
          </p>
        )}
        {groups && !loading && unavailable.length > 0 && (
          <div
            role="alert"
            className="space-y-2 rounded-md border border-warning-border bg-warning-subtle p-3 text-warning"
          >
            <p>선택 후 사용할 수 없게 된 근거가 {unavailable.length}개 있습니다.</p>
            <Button
              type="button"
              size="sm"
              variant="base"
              disabled={submitting}
              onClick={() => setSelection(ids.filter(id => available.has(id)))}
            >
              사용할 수 없는 항목 제외
            </Button>
          </div>
        )}
        {groups && (
          <div className="grid min-w-0 items-start gap-4 sm:grid-cols-2">
            {groups.map(group => {
              const count = group.options.filter(option => option.evidence && selected.has(option.id)).length;
              return (
                <fieldset key={group.kind} className="min-w-0 space-y-2 rounded-lg border border-dark-200 p-3">
                  <legend className="px-1 text-sm font-medium">
                    {kindLabels[group.kind] ?? group.kind} · {count}/{group.limit}개
                  </legend>
                  {group.options.length === 0 && <p className="text-sm text-dark-600">저장된 자료가 없습니다.</p>}
                  {group.options.map((option, index) => {
                    const item = option.evidence;
                    const checked = !!item && selected.has(option.id);
                    const label = option.label || option.id;
                    const atLimit = count >= group.limit;
                    const exclusion = !item
                      ? '보낼 수 있는 정보가 부족하거나 주소가 유효하지 않습니다.'
                      : !checked &&
                        (atLimit
                          ? '사용할 수 있는 개수에 도달했습니다. 다른 자료의 선택을 해제해 주세요.'
                          : option.includedByDefault
                            ? '이번 생성에서 제외'
                            : '선택하면 이번 생성에 포함');
                    return (
                      <div
                        key={`${option.id}:${index}`}
                        className="min-w-0 space-y-1 rounded-md bg-surface-50 p-2 text-sm [overflow-wrap:anywhere]"
                      >
                        <label className="flex items-start gap-2 font-medium">
                          <input
                            type="checkbox"
                            checked={checked}
                            disabled={loading || submitting || !item || (!checked && atLimit)}
                            onChange={() => toggle(option.id)}
                            className="mt-1 shrink-0"
                          />
                          {label}
                        </label>
                        {exclusion && <p className="text-xs text-dark-600">{exclusion}</p>}
                        {item && (
                          <div className="space-y-1 pl-5 text-dark-700">
                            {item.title && item.title !== label && <p>{item.title}</p>}
                            {item.displayText && item.displayText !== label && <p>{item.displayText}</p>}
                            {item.url && <p>{item.url}</p>}
                            {item.alt && item.alt !== label && <p>{item.alt}</p>}
                            {item.description && <p>{item.description}</p>}
                            {item.snippet && <p>{item.snippet}</p>}
                            <p className="text-xs text-dark-600">
                              {[
                                item.platform,
                                item.screenType,
                                item.stepCount == null ? null : `${item.stepCount}단계`,
                                item.hostname,
                              ]
                                .filter(Boolean)
                                .join(' · ')}
                            </p>
                            {!!item.stepCaptions?.length && (
                              <ol className="list-decimal pl-5">
                                {item.stepCaptions.map((caption, position) => (
                                  <li key={position}>{caption}</li>
                                ))}
                              </ol>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </fieldset>
              );
            })}
          </div>
        )}
        <div className="sticky bottom-0 flex flex-wrap justify-end gap-2 border-t border-dark-200 bg-white pt-3 pb-1">
          <Button
            type="button"
            variant="base"
            disabled={loading || submitting}
            onClick={() => {
              if (groups) setSelection(ids);
              void refetch().catch(() => {});
            }}
          >
            근거 다시 조회
          </Button>
          <Button
            type="submit"
            disabled={!groups || loading || !!error || submitting || unavailable.length > 0}
            variant="contained"
            color="primary"
          >
            {submitting ? '요청 중...' : '선택한 근거로 생성'}
          </Button>
        </div>
      </form>
    </AdminModal>
  );
}

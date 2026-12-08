'use client';

import { Button, Pencil } from '@darun/ui';
import { AdminEmptyState, AdminErrorState, AdminLoadingState } from '@darun/ui-admin';
import { bind } from '@darun/utils-structure-react';
import { useState } from 'react';
import { useProductFeatureTable } from './useProductFeatureTable';

export const ProductFeatureTable = bind(
  useProductFeatureTable,
  ({
    features,
    productId,
    loading,
    error,
    editFeature,
    editScreenshots,
    refetch,
    translationAction,
    editComparison,
    changeArchive,
  }) => {
    const [showArchived, setShowArchived] = useState(false);
    if (loading) {
      return <AdminLoadingState />;
    }

    if (error) {
      return (
        <AdminErrorState
          error={error}
          action={
            <Button
              type="button"
              onClick={() => refetch()}
              variant="contained"
              color="primary"
              className="active:scale-[0.98] motion-reduce:transform-none"
            >
              다시 시도
            </Button>
          }
        />
      );
    }

    const visibleFeatures = features?.filter(feature => Boolean(feature.archivedAt) === showArchived) ?? [];

    return (
      <>
        <div className="flex gap-2 px-4 py-3" role="group" aria-label="기능 상태 필터">
          <Button
            type="button"
            size="sm"
            variant="contained"
            color={showArchived ? 'secondary' : 'primary'}
            aria-pressed={!showArchived}
            onClick={() => setShowArchived(false)}
          >
            현재 기능
          </Button>
          <Button
            type="button"
            size="sm"
            variant="contained"
            color={showArchived ? 'primary' : 'secondary'}
            aria-pressed={showArchived}
            onClick={() => setShowArchived(true)}
          >
            보관된 기능
          </Button>
        </div>
        {visibleFeatures.length === 0 ? (
          <AdminEmptyState
            title={showArchived ? '보관된 기능이 없습니다.' : '현재 기능이 없습니다.'}
            description={showArchived ? undefined : '새로운 기능을 추가하거나 보관된 기능을 복원하세요.'}
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-[320px] w-full border-collapse table-fixed text-sm" aria-label="기능 목록">
              <thead className="bg-surface-100 text-left text-dark-900">
                <tr>
                  <th className="w-[60px] border-b border-r border-dark-200 px-2 sm:w-[70px] sm:px-4 py-3 font-medium text-center">
                    이모지
                  </th>
                  <th className="w-[120px] border-b border-r border-border px-2 sm:w-[200px] sm:px-4 py-3 font-medium">
                    이름
                  </th>
                  <th className="border-b border-r border-dark-200 px-2 py-3 font-medium sm:px-4">설명</th>
                  <th className="w-[112px] border-b border-border px-2 sm:w-[150px] sm:px-4 py-3 last:border-r-0">
                    <span className="sr-only">작업</span>
                  </th>
                </tr>
              </thead>
              <tbody className="bg-white">
                {visibleFeatures.map(feature => (
                  <tr
                    key={feature.id}
                    className="border-b border-dark-200 transition hover:bg-surface-100 last:border-b-0"
                  >
                    <td className="align-top border-r border-border px-2 py-3 sm:px-4 text-center">
                      <span className="p-1 text-base font-medium text-foreground select-none">{feature.emoji}</span>
                    </td>
                    <td className="align-top border-r border-border px-2 py-3 sm:px-4">
                      <div className="truncate text-sm font-medium text-foreground" title={feature.name ?? undefined}>
                        {feature.name}
                      </div>
                      {!showArchived && translationAction && (
                        <div className="mt-2">{translationAction(feature.id)}</div>
                      )}
                    </td>
                    <td className="align-top border-r border-border px-2 py-3 sm:px-4">
                      <div className="line-clamp-2 text-sm text-muted-foreground" title={feature.summary ?? undefined}>
                        {feature.summary}
                      </div>
                      {showArchived && feature.archivedAt && (
                        <div className="mt-1 whitespace-normal break-words text-xs text-muted-foreground">
                          <time dateTime={feature.archivedAt}>
                            {new Intl.DateTimeFormat('ko-KR', { dateStyle: 'medium', timeZone: 'Asia/Seoul' }).format(
                              new Date(feature.archivedAt)
                            )}{' '}
                            보관
                          </time>
                          {feature.archiveNote && <p>{feature.archiveNote}</p>}
                        </div>
                      )}
                    </td>
                    <td className="px-2 py-3 sm:px-4 align-top">
                      <div className="flex flex-col items-end gap-1">
                        {!showArchived && productId && (
                          <Button
                            onClick={() => editFeature(feature.id, productId)}
                            variant="contained"
                            color="secondary"
                            size="sm"
                            className="gap-2 shrink-0"
                          >
                            <Pencil size={16} className="shrink-0" aria-hidden="true" />
                            정보 수정
                          </Button>
                        )}
                        {showArchived && changeArchive && productId && (
                          <Button
                            type="button"
                            variant="contained"
                            color="secondary"
                            size="sm"
                            aria-label={`${feature.name} 복원`}
                            onClick={() =>
                              changeArchive({
                                id: feature.id,
                                productId,
                                name: feature.name,
                                revision: feature.revision,
                                archived: true,
                              })
                            }
                          >
                            복원
                          </Button>
                        )}
                        {(editScreenshots || (!showArchived && (editComparison || changeArchive))) && (
                          <details className="flex flex-col items-end text-right">
                            <summary
                              aria-label={`${feature.name} 작업 더보기`}
                              className="inline-flex min-h-10 cursor-pointer items-center rounded-xl px-3 text-sm font-semibold text-muted-foreground hover:bg-muted hover:text-foreground"
                            >
                              더보기
                            </summary>
                            <div className="mt-1 flex flex-col items-end gap-1">
                              {editScreenshots && (
                                <Button
                                  type="button"
                                  variant="text"
                                  color="secondary"
                                  size="sm"
                                  onClick={() => editScreenshots(feature.id)}
                                  aria-label={feature.name ? `${feature.name} 화면 연결` : '화면 연결'}
                                >
                                  화면 연결
                                </Button>
                              )}
                              {!showArchived && editComparison && productId && (
                                <Button
                                  type="button"
                                  variant="text"
                                  color="secondary"
                                  size="sm"
                                  aria-label={`${feature.name} 비교 기준 연결`}
                                  onClick={() =>
                                    editComparison({
                                      id: feature.id,
                                      name: feature.name,
                                      productId,
                                      revision: feature.revision,
                                    })
                                  }
                                >
                                  비교 기준 연결
                                </Button>
                              )}
                              {!showArchived && changeArchive && productId && (
                                <Button
                                  type="button"
                                  variant="text"
                                  color="secondary"
                                  size="sm"
                                  className="text-destructive hover:bg-destructive-subtle"
                                  aria-label={`${feature.name} 보관`}
                                  onClick={() =>
                                    changeArchive({
                                      id: feature.id,
                                      productId,
                                      name: feature.name,
                                      revision: feature.revision,
                                      archived: false,
                                    })
                                  }
                                >
                                  보관
                                </Button>
                              )}
                            </div>
                          </details>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </>
    );
  }
);

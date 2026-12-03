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
                  <th className="w-[88px] border-b border-r border-dark-200 px-2 sm:w-[180px] sm:px-4 py-3 font-medium">
                    이름
                  </th>
                  <th className="border-b border-r border-dark-200 px-2 py-3 font-medium sm:px-4">설명</th>
                  <th className="w-[108px] border-b border-dark-200 px-2 sm:w-[230px] sm:px-4 py-3 last:border-r-0">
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
                    <td className="border-r border-dark-200 px-2 py-3 sm:px-4 text-center">
                      <span className="p-1 text-base font-medium text-dark-900 select-none">{feature.emoji}</span>
                    </td>
                    <td className="border-r border-dark-200 px-2 py-3 sm:px-4">
                      <div className="truncate text-sm font-medium text-dark-900" title={feature.name ?? undefined}>
                        {feature.name}
                      </div>
                    </td>
                    <td className="border-r border-dark-200 px-2 py-3 sm:px-4">
                      <div className="truncate text-sm text-dark-500" title={feature.summary ?? undefined}>
                        {feature.summary}
                      </div>
                      {showArchived && feature.archivedAt && (
                        <div className="mt-1 whitespace-normal break-words text-xs text-dark-500">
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
                    <td className="px-2 py-3 sm:px-4">
                      <div className="flex flex-col items-end gap-2">
                        {!showArchived && productId && (
                          <Button
                            onClick={() => editFeature(feature.id, productId)}
                            variant="contained"
                            color="secondary"
                            size="sm"
                            className="gap-2 shrink-0 active:scale-[0.98] motion-reduce:transform-none"
                          >
                            <Pencil size={16} className="shrink-0" aria-hidden="true" />
                            정보 수정
                          </Button>
                        )}
                        {editScreenshots && (
                          <Button
                            type="button"
                            variant="contained"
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
                            variant="contained"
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
                        {!showArchived && translationAction?.(feature.id)}
                        {changeArchive && productId && (
                          <Button
                            type="button"
                            variant="contained"
                            color="secondary"
                            size="sm"
                            aria-label={`${feature.name} ${showArchived ? '복원' : '보관'}`}
                            onClick={() =>
                              changeArchive({
                                id: feature.id,
                                productId,
                                name: feature.name,
                                revision: feature.revision,
                                archived: showArchived,
                              })
                            }
                          >
                            {showArchived ? '복원' : '보관'}
                          </Button>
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

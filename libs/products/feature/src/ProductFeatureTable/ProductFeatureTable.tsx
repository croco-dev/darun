'use client';

import { Button, Pencil } from '@darun/ui';
import { AdminErrorState, AdminLoadingState, AdminMoreMenu, AdminMoreMenuItem } from '@darun/ui-admin';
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
    editRelease,
    refetch,
    editComparison,
    changeArchive,
  }) => {
    const [showArchived, setShowArchived] = useState(false);
    if (loading) {
      return <AdminLoadingState size="sm" className="px-5" />;
    }

    if (error) {
      return (
        <AdminErrorState
          error={error}
          action={
            <Button type="button" onClick={() => refetch()} variant="contained" color="primary">
              다시 시도
            </Button>
          }
        />
      );
    }

    const visibleFeatures = features?.filter(feature => Boolean(feature.archivedAt) === showArchived) ?? [];
    const archivedCount = features?.filter(feature => feature.archivedAt).length ?? 0;

    return (
      <>
        {visibleFeatures.length === 0 ? (
          <p className="px-5 py-3 text-sm text-muted-foreground">
            {showArchived
              ? '보관된 기능이 없습니다.'
              : '현재 기능이 없습니다. 새 기능을 추가하거나 보관된 기능을 복원하세요.'}
          </p>
        ) : (
          <ul aria-label={showArchived ? '보관된 기능 목록' : '기능 목록'}>
            {visibleFeatures.map(feature => (
              <li
                key={feature.id}
                aria-label={[feature.name, feature.summary].filter(Boolean).join(' ')}
                className="group flex items-start gap-3 px-5 py-1.5 transition-colors hover:bg-surface-100 motion-reduce:transition-none"
              >
                <span className="w-6 shrink-0 select-none pt-1 text-center text-base leading-6" aria-hidden="true">
                  {feature.emoji}
                </span>
                <div className="min-w-0 flex-1 py-1">
                  <p className="truncate text-sm leading-6" title={feature.summary ?? undefined}>
                    <span className="font-medium text-foreground">{feature.name}</span>
                    {feature.summary && <span className="ml-2 text-muted-foreground">{feature.summary}</span>}
                  </p>
                  {showArchived && feature.archivedAt && (
                    <div className="whitespace-normal break-words text-xs text-muted-foreground">
                      <time dateTime={feature.archivedAt}>
                        {new Intl.DateTimeFormat('ko-KR', { dateStyle: 'medium', timeZone: 'Asia/Seoul' }).format(
                          new Date(feature.archivedAt)
                        )}{' '}
                        보관
                      </time>
                      {feature.archiveNote && <p>{feature.archiveNote}</p>}
                    </div>
                  )}
                </div>
                <div className="flex shrink-0 items-center">
                  {!showArchived && productId && (
                    <Button
                      onClick={() => editFeature(feature.id, productId)}
                      variant="text"
                      color="secondary"
                      size="sm"
                      aria-label={`${feature.name} 정보 수정`}
                      className="min-h-10 gap-1.5 px-2 py-1.5 font-medium xl:min-h-8"
                    >
                      <Pencil size={14} className="shrink-0" aria-hidden="true" />
                      수정
                    </Button>
                  )}
                  {showArchived && changeArchive && productId && (
                    <Button
                      type="button"
                      variant="text"
                      color="secondary"
                      size="sm"
                      className="min-h-10 px-2 py-1.5 font-medium xl:min-h-8"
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
                  {(editScreenshots || !showArchived) && (
                    <AdminMoreMenu label={`${feature.name} 작업 더보기`}>
                      {editScreenshots && (
                        <AdminMoreMenuItem onClick={() => editScreenshots(feature.id)}>화면 연결</AdminMoreMenuItem>
                      )}
                      {!showArchived && (
                        <AdminMoreMenuItem onClick={() => editRelease({ id: feature.id, name: feature.name })}>
                          정식 출시 관리
                        </AdminMoreMenuItem>
                      )}
                      {!showArchived && editComparison && productId && (
                        <AdminMoreMenuItem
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
                        </AdminMoreMenuItem>
                      )}
                      {!showArchived && changeArchive && productId && (
                        <AdminMoreMenuItem
                          tone="danger"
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
                        </AdminMoreMenuItem>
                      )}
                    </AdminMoreMenu>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
        {(showArchived || archivedCount > 0) && (
          <div className="px-5 pb-1 pt-1">
            <Button
              type="button"
              variant="text"
              color="secondary"
              size="sm"
              aria-pressed={showArchived}
              className="min-h-10 px-2 py-1 font-medium text-muted-foreground hover:text-foreground xl:min-h-8"
              onClick={() => setShowArchived(value => !value)}
            >
              {showArchived ? '현재 기능 보기' : `보관된 기능 ${archivedCount}개 보기`}
            </Button>
          </div>
        )}
      </>
    );
  }
);

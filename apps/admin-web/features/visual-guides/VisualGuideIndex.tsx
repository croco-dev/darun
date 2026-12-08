'use client';

import { useQuery } from '@apollo/client/react';
import { AdminVisualGuideIndexDocument } from '@darun/provider-graphql';
import { Button, Chip } from '@darun/ui';
import { AdminEmptyState, AdminErrorState, AdminLoadingState, AdminPanel } from '@darun/ui-admin';
import { Link } from '@darun/utils-router';
import { useState } from 'react';

export function VisualGuideIndex() {
  const [after, setAfter] = useState<string | null>(null);
  const { data, loading, error, refetch } = useQuery(AdminVisualGuideIndexDocument, {
    variables: { after },
    fetchPolicy: 'no-cache',
  });

  if (loading) return <AdminLoadingState />;
  if (error) {
    return (
      <AdminPanel>
        <AdminErrorState
          title="자료집 목록을 불러오지 못했습니다."
          error={error}
          action={
            <Button variant="contained" color="secondary" onClick={() => void refetch()}>
              다시 불러오기
            </Button>
          }
        />
      </AdminPanel>
    );
  }

  const page = data?.adminVisualGuides;
  return (
    <AdminPanel className="space-y-4 p-4 sm:p-6">
      {page?.nodes.length ? (
        <ul className="divide-y divide-border">
          {page.nodes.map(guide => (
            <li key={guide.slug} className="flex flex-wrap items-center justify-between gap-2 py-3">
              <Link
                className="min-w-0 break-words font-semibold text-foreground underline-offset-2 hover:underline"
                href={`/visual-guides/${guide.slug}`}
              >
                {guide.title}
              </Link>
              <Chip color={guide.published ? 'success' : 'filledGray'}>{guide.published ? '발행됨' : '초안'}</Chip>
            </li>
          ))}
        </ul>
      ) : (
        <AdminEmptyState
          title={after ? '이 페이지에 자료집이 없습니다.' : '아직 만든 화면 자료집이 없습니다.'}
          description={after ? undefined : '공개 화면을 골라 선정 이유와 함께 묶어 보세요.'}
          action={
            after ? undefined : (
              <Button as={Link} href="/visual-guides/new" variant="contained" color="primary" size="sm">
                새 자료집
              </Button>
            )
          }
        />
      )}
      <div className="flex flex-wrap gap-2">
        {after && (
          <Button variant="contained" color="secondary" size="sm" onClick={() => setAfter(null)}>
            첫 페이지
          </Button>
        )}
        {page?.next && (
          <Button variant="contained" color="secondary" size="sm" onClick={() => setAfter(page.next)}>
            다음 페이지
          </Button>
        )}
      </div>
    </AdminPanel>
  );
}

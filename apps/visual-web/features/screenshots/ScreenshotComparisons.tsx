'use client';

import { gql, NetworkStatus } from '@apollo/client';
import { useQuery } from '@apollo/client/react';
import { VisualScreenshotComparisonsDocument, type VisualScreenshotComparisonsQuery } from '@darun/provider-graphql';
import { cn, focusRingClassName } from '@darun/ui';
import { useState } from 'react';
import { DetailListError } from '../detail/DetailListError';
import { SegmentedFilter } from '../explorer/FilterControls';
import { isScreenshotComparisonsSchemaMissing } from './screenshotDetailSchemaCompatibility';
import { ScreenshotImage } from './ScreenshotImage';

gql`
  query VisualScreenshotComparisons($screenshotId: ID!) {
    visualScreenshotComparisons(screenshotId: $screenshotId) {
      id
      title
      purpose
      items {
        screenshotId
        label
        imageUrl
        imageAlt
      }
    }
  }
`;

type Comparison = VisualScreenshotComparisonsQuery['visualScreenshotComparisons'][number];

export function ComparisonScreens({
  items,
  screenshotId,
}: Readonly<{ items: Comparison['items']; screenshotId?: string }>) {
  const [selection, setSelection] = useState(screenshotId);
  const selected = items.find(item => item.screenshotId === selection) ?? items[0];
  const wideColumns = items.length === 4 ? 'xl:grid-cols-4' : items.length === 3 ? 'xl:grid-cols-3' : '';
  return (
    <>
      <div className="max-w-full overflow-x-auto md:hidden">
        <SegmentedFilter
          label="비교할 화면"
          value={selected?.screenshotId ?? null}
          options={items.map(item => ({ value: item.screenshotId, label: item.label }))}
          allLabel={null}
          onChange={setSelection}
        />
      </div>
      <ol className={cn('grid items-start gap-4 md:grid-cols-2', wideColumns)}>
        {items.map(item => (
          <li
            key={item.screenshotId}
            className={cn('min-w-0 rounded-2xl bg-muted p-3', item === selected ? 'block' : 'hidden md:block')}
          >
            <figure className="flex flex-col gap-2">
              <figcaption className="text-sm font-semibold [overflow-wrap:anywhere] text-foreground">
                {item.label}
              </figcaption>
              <div className="mx-auto w-full max-w-xs">
                <ScreenshotImage
                  src={item.imageUrl}
                  alt={item.imageAlt}
                  href={`/screenshots/${encodeURIComponent(item.screenshotId)}`}
                  prefetch={false}
                  linkLabel={`${item.label} 원본 화면 상세`}
                  cardSizes="(min-width: 1280px) 20vw, (min-width: 768px) 35vw, 80vw"
                  showAltOnError
                />
              </div>
            </figure>
          </li>
        ))}
      </ol>
    </>
  );
}

function ComparisonPanel({ group, screenshotId }: { group: Comparison; screenshotId: string }) {
  return (
    <details className="min-w-0 rounded-2xl border border-border bg-background">
      <summary
        className={cn(
          'flex min-h-11 cursor-pointer items-center rounded-2xl px-4 py-3 text-sm font-semibold [overflow-wrap:anywhere] text-foreground',
          focusRingClassName
        )}
      >
        {group.title}
      </summary>
      <div className="flex flex-col gap-4 border-t border-border p-4">
        <p className="text-sm whitespace-pre-wrap [overflow-wrap:anywhere] text-muted-foreground">{group.purpose}</p>
        <ComparisonScreens items={group.items} screenshotId={screenshotId} />
      </div>
    </details>
  );
}

export function ScreenshotComparisons({ screenshotId }: { screenshotId: string }) {
  const { data, error, networkStatus, refetch } = useQuery(VisualScreenshotComparisonsDocument, {
    variables: { screenshotId },
    fetchPolicy: 'no-cache',
    notifyOnNetworkStatusChange: true,
  });
  const groups = data?.visualScreenshotComparisons;
  const retrying = networkStatus === NetworkStatus.refetch;
  const failed = retrying || (error !== undefined && !isScreenshotComparisonsSchemaMissing(error));
  if (!failed && !groups?.length) return null;

  return (
    <section aria-labelledby="screenshot-comparison-heading" className="flex min-w-0 flex-col gap-3">
      <h2 id="screenshot-comparison-heading" className="text-lg font-bold tracking-tight text-foreground">
        관련 화면 비교
      </h2>
      {failed && (
        <DetailListError
          message="관련 화면 비교를 불러오지 못했어요."
          retryLabel="관련 화면 비교 다시 시도"
          retrying={retrying}
          onRetry={() => void refetch().catch(() => {})}
        />
      )}
      {groups?.map(group => (
        <ComparisonPanel key={group.id} group={group} screenshotId={screenshotId} />
      ))}
    </section>
  );
}

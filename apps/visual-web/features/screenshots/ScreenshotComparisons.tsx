'use client';

import { gql } from '@apollo/client';
import { useQuery } from '@apollo/client/react';
import { VisualScreenshotComparisonsDocument, type VisualScreenshotComparisonsQuery } from '@darun/provider-graphql';
import { Link } from '@darun/utils-router';
import { useState } from 'react';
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
      <div role="group" aria-label="비교할 화면" className="flex flex-wrap gap-2 md:hidden">
        {items.map(item => (
          <button
            key={item.screenshotId}
            type="button"
            aria-pressed={item === selected}
            className="min-h-11 min-w-0 rounded-lg border border-dark-300 px-3 text-sm [overflow-wrap:anywhere] aria-pressed:border-dark-900 aria-pressed:bg-dark-900 aria-pressed:text-white"
            onClick={() => setSelection(item.screenshotId)}
          >
            {item.label}
          </button>
        ))}
      </div>
      <ol className={`grid items-start gap-4 md:grid-cols-2 ${wideColumns}`}>
        {items.map(item => (
          <li
            key={item.screenshotId}
            className={`min-w-0 rounded-lg bg-surface-100 p-3 ${item === selected ? 'block' : 'hidden md:block'}`}
          >
            <figure className="space-y-2">
              <figcaption className="font-semibold [overflow-wrap:anywhere]">{item.label}</figcaption>
              <div className="[&_img]:mx-auto [&_img]:max-h-[60dvh] [&_img]:w-auto [&_img]:max-w-full">
                <ScreenshotImage
                  src={item.imageUrl}
                  alt={item.imageAlt}
                  cardSizes="(min-width: 1280px) 30vw, (min-width: 768px) 42vw, 90vw"
                  showAltOnError
                />
              </div>
              <Link
                href={`/screenshots/${encodeURIComponent(item.screenshotId)}`}
                prefetch={false}
                className="inline-flex min-h-11 items-center text-sm underline"
              >
                원본 화면 상세<span className="sr-only"> · {item.label}</span>
              </Link>
            </figure>
          </li>
        ))}
      </ol>
    </>
  );
}

function ComparisonPanel({ group, screenshotId }: { group: Comparison; screenshotId: string }) {
  return (
    <details className="min-w-0 rounded-xl border border-dark-150 bg-white">
      <summary className="cursor-pointer px-4 py-3 font-semibold [overflow-wrap:anywhere] focus-visible:outline-2">
        {group.title}
      </summary>
      <div className="space-y-4 border-t border-dark-150 p-4">
        <p className="whitespace-pre-wrap [overflow-wrap:anywhere] text-sm text-dark-700">{group.purpose}</p>
        <ComparisonScreens items={group.items} screenshotId={screenshotId} />
      </div>
    </details>
  );
}

export function ScreenshotComparisons({ screenshotId }: { screenshotId: string }) {
  const { data } = useQuery(VisualScreenshotComparisonsDocument, {
    variables: { screenshotId },
    fetchPolicy: 'no-cache',
  });
  const groups = data?.visualScreenshotComparisons;
  if (!groups?.length) return null;

  return (
    <section aria-labelledby="screenshot-comparison-heading" className="min-w-0 space-y-3">
      <h2 id="screenshot-comparison-heading" className="text-lg font-bold">
        관련 화면 비교
      </h2>
      {groups.map(group => (
        <ComparisonPanel key={group.id} group={group} screenshotId={screenshotId} />
      ))}
    </section>
  );
}

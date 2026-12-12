'use client';

import type { ApolloClient } from '@apollo/client';
import { useApolloClient } from '@apollo/client/react';
import { VisualScreenshotsOnExplorerDocument } from '@darun/provider-graphql';
import { useEffect, useRef, useState } from 'react';
import { ExplorerHeading } from '../explorer/ExplorerHeading';
import { GalleryCard, GalleryGrid } from '../gallery/GalleryCard';
import { VISUAL_SCREENSHOTS_PAGE_SIZE } from './documents';
import { readLayout, similarity } from './layoutSimilarity';
import { comparisonThumbnail } from './ResponsiveScreenshotImage';
import { mapEdgeToCard, type ScreenshotCard } from './useScreenshotExplorer';

type Result = { card: ScreenshotCard; score: number };
const formats = ['image/jpeg', 'image/png', 'image/webp'];

async function compareCard(card: ScreenshotCard, reference: Float32Array, signal: AbortSignal) {
  try {
    const image = await fetch(comparisonThumbnail(card.imageUrl), {
      signal: AbortSignal.any([signal, AbortSignal.timeout(15000)]),
      credentials: 'omit',
    });
    if (!image.ok) return null;
    const layout = await readLayout(await image.blob());
    return { card, score: similarity(reference, layout) };
  } catch {
    return null;
  }
}

function resultMessage(count: number, skipped: number) {
  if (!count) return skipped ? '화면을 비교하지 못했어요. 다시 시도해 주세요.' : '아직 공개된 화면이 없어요.';
  const summary = `비슷한 순서로 ${count}개를 보여드려요.`;
  return skipped ? `${summary} 불러오지 못한 화면 ${skipped}개는 제외했어요.` : summary;
}

async function* publicPages(client: ApolloClient, signal: AbortSignal) {
  const loadPage = (after: string | null) =>
    client.query({
      query: VisualScreenshotsOnExplorerDocument,
      variables: { first: VISUAL_SCREENSHOTS_PAGE_SIZE, after },
      fetchPolicy: 'no-cache',
      context: { queryDeduplication: false, fetchOptions: { signal } },
    });

  let after: string | null = null;
  const cursors = new Set<string>();
  while (!signal.aborted) {
    const response = await loadPage(after);
    signal.throwIfAborted();
    const page = response.data?.visualScreenshots;
    if (!page) throw new Error('Missing screenshots');
    const cards = page.edges.flatMap(edge => (edge?.node ? (mapEdgeToCard(edge.node) ?? []) : []));
    yield { cards, totalCount: page.totalCount };
    if (!page.pageInfo.hasNextPage) break;
    after = page.pageInfo.endCursor ?? null;
    if (!after || cursors.has(after)) throw new Error('Invalid screenshot cursor');
    cursors.add(after);
  }
}

async function rankScreenshots(
  client: ApolloClient,
  reference: Float32Array,
  signal: AbortSignal,
  setResults: (results: Result[]) => void,
  setMessage: (message: string) => void
) {
  let best: Result[] = [];
  let checked = 0;
  let skipped = 0;
  for await (const { cards, totalCount } of publicPages(client, signal)) {
    for (let i = 0; i < cards.length; i += 4) {
      setMessage(`공개 화면 ${totalCount}개 중 ${checked}개 확인 중…`);
      const batch = await Promise.all(cards.slice(i, i + 4).map(card => compareCard(card, reference, signal)));
      signal.throwIfAborted();
      const matches = batch.filter(match => match !== null);
      checked += batch.length;
      skipped += batch.length - matches.length;
      best = [...best, ...matches].sort((a, b) => b.score - a.score).slice(0, 12);
    }
    setResults(best);
  }
  if (!signal.aborted) setMessage(resultMessage(best.length, skipped));
}

export function SimilarScreenshots() {
  const client = useApolloClient();
  const current = useRef<AbortController | null>(null);
  const [results, setResults] = useState<Result[]>([]);
  const [message, setMessage] = useState('');
  useEffect(() => () => current.current?.abort(), []);

  async function search(file: File) {
    current.current?.abort();
    const controller = new AbortController();
    current.current = controller;
    const { signal } = controller;
    setResults([]);
    if (!formats.includes(file.type) || file.size > 10 * 1024 * 1024) {
      setMessage('10MB 이하의 JPG, PNG, WebP 파일을 선택해 주세요.');
      return;
    }
    setMessage('이미지를 읽고 있어요.');
    let reference: Float32Array;
    try {
      reference = await readLayout(file);
    } catch {
      if (!signal.aborted) setMessage('이미지를 읽을 수 없어요. 다른 파일을 선택해 주세요.');
      return;
    }
    try {
      await rankScreenshots(client, reference, signal, setResults, setMessage);
    } catch {
      if (!signal.aborted) {
        setResults([]);
        setMessage('공개 화면을 불러오지 못했어요. 파일을 다시 선택해 주세요.');
      }
    }
  }

  return (
    <div className="space-y-5">
      <ExplorerHeading
        title="이미지로 비슷한 화면 찾기"
        description="공개 화면과 배치를 비교해 최대 12개를 보여드려요. 선택한 이미지는 이 기기에서만 사용해요."
      />
      <label className="inline-flex min-h-12 cursor-pointer items-center rounded-xl bg-primary px-5 text-sm font-semibold text-primary-foreground focus-within:ring-2 focus-within:ring-ring focus-within:ring-offset-2">
        <span>이미지 선택</span>
        <input
          type="file"
          className="sr-only"
          accept={formats.join(',')}
          aria-describedby="formats"
          onChange={event => {
            const file = event.currentTarget.files?.[0];
            event.currentTarget.value = '';
            if (file) void search(file);
          }}
        />
      </label>
      <span id="formats" className="ml-3 text-xs text-muted-foreground">
        JPG, PNG, WebP · 최대 10MB
      </span>
      <output className="block text-sm">{message}</output>
      {results.length > 0 && (
        <GalleryGrid>
          {results.map(({ card }) => (
            <GalleryCard
              key={card.id}
              href={{ href: `/screenshots/${encodeURIComponent(card.id)}`, prefetch: false }}
              imageUrl={card.imageUrl}
              imageAlt={card.imageAlt}
              title={card.title || card.imageAlt || card.product.name}
              meta={card.product.name}
            />
          ))}
        </GalleryGrid>
      )}
    </div>
  );
}

'use client';

import type { ApolloClient } from '@apollo/client';
import { useApolloClient } from '@apollo/client/react';
import { VisualScreenshotsOnExplorerDocument } from '@darun/provider-graphql';
import { cn, ImageUp } from '@darun/ui';
import { useEffect, useRef, useState } from 'react';
import { ExplorerHeading } from '../explorer/ExplorerHeading';
import { GalleryCard, GalleryGrid } from '../gallery/GalleryCard';
import { VISUAL_SCREENSHOTS_PAGE_SIZE } from './documents';
import { readLayout, similarity } from './layoutSimilarity';
import { comparisonThumbnail } from './ResponsiveScreenshotImage';
import { mapEdgeToCard, type ScreenshotCard } from './useScreenshotExplorer';

type Result = { card: ScreenshotCard; score: number };
type Search = { results: Result[]; message: string };

const UNFINISHED_MESSAGE =
  '비교가 끝나기 전에 나가서 일부 화면만 비교한 결과예요. 파일을 다시 선택하면 처음부터 비교해요.';

/** The last results stay in this tab's memory, so opening one and coming back does not need the image again. */
let lastSearch: Search | null = null;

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
): Promise<string> {
  let best: Result[] = [];
  let checked = 0;
  let skipped = 0;
  try {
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
  } catch (error) {
    if (signal.aborted || !best.length) throw error;
    return `일부 화면을 불러오지 못해 ${checked}개까지만 비교했어요. 파일을 다시 선택하면 처음부터 비교해요.`;
  }
  return resultMessage(best.length, skipped);
}

function isTextEntry(target: EventTarget | null) {
  return (
    (target instanceof HTMLInputElement && target.type !== 'file') ||
    target instanceof HTMLTextAreaElement ||
    (target instanceof HTMLElement && target.isContentEditable)
  );
}

export function SimilarScreenshots() {
  const client = useApolloClient();
  const current = useRef<AbortController | null>(null);
  const [results, setResults] = useState<Result[]>(lastSearch?.results ?? []);
  const [message, setMessage] = useState(lastSearch?.message ?? '');
  const [dragging, setDragging] = useState(false);
  const searchRef = useRef<(file: File) => Promise<void>>(async () => {});
  useEffect(() => () => current.current?.abort(), []);
  useEffect(() => {
    const onPaste = (event: ClipboardEvent) => {
      if (isTextEntry(event.target)) return;
      const file = [...(event.clipboardData?.files ?? [])].find(item => item.type.startsWith('image/'));
      if (!file) return;
      event.preventDefault();
      void searchRef.current(file);
    };
    document.addEventListener('paste', onPaste);
    return () => document.removeEventListener('paste', onPaste);
  }, []);

  async function search(file: File) {
    current.current?.abort();
    const controller = new AbortController();
    current.current = controller;
    const { signal } = controller;
    lastSearch = null;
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
      let ranked: Result[] = [];
      const showResults = (next: Result[]) => {
        ranked = next;
        lastSearch = { results: next, message: UNFINISHED_MESSAGE };
        setResults(next);
      };
      const finalMessage = await rankScreenshots(client, reference, signal, showResults, setMessage);
      if (signal.aborted) return;
      lastSearch = { results: ranked, message: finalMessage };
      setMessage(finalMessage);
    } catch {
      if (!signal.aborted) {
        lastSearch = null;
        setResults([]);
        setMessage('공개 화면을 불러오지 못했어요. 파일을 다시 선택해 주세요.');
      }
    }
  }
  useEffect(() => {
    searchRef.current = search;
  });

  return (
    <div className="space-y-5">
      <ExplorerHeading
        title="이미지로 비슷한 화면 찾기"
        description="공개 화면과 배치를 비교해 최대 12개를 보여드려요. 선택한 이미지는 이 기기에서만 사용해요."
      />
      <label
        onDragOver={event => {
          event.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={event => {
          event.preventDefault();
          setDragging(false);
          const file = event.dataTransfer.files[0];
          if (file) void search(file);
        }}
        className={cn(
          'flex min-h-56 cursor-pointer flex-col items-center justify-center gap-3 rounded-card border-2 border-dashed px-6 py-10 text-center focus-within:ring-2 focus-within:ring-ring focus-within:ring-offset-2',
          dragging ? 'border-foreground bg-muted' : 'border-border hover:border-border-strong'
        )}
      >
        <ImageUp size={28} className="text-muted-foreground" aria-hidden="true" />
        <span className="text-base font-semibold text-foreground [word-break:keep-all]">
          이미지를 끌어 놓거나 붙여 넣으세요
        </span>
        <span className="inline-flex min-h-11 items-center rounded-xl bg-primary px-5 text-sm font-semibold text-primary-foreground">
          이미지 선택
        </span>
        <span id="formats" className="text-xs text-muted-foreground">
          JPG, PNG, WebP · 최대 10MB
        </span>
        <input
          type="file"
          className="sr-only"
          aria-label="이미지 선택"
          accept={formats.join(',')}
          aria-describedby="formats"
          onChange={event => {
            const file = event.currentTarget.files?.[0];
            event.currentTarget.value = '';
            if (file) void search(file);
          }}
        />
      </label>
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

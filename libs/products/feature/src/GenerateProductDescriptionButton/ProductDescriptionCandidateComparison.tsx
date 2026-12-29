import {
  type GetProductDescriptionCandidateReviewQuery,
  ProductDescriptionReviewParagraphFieldsFragmentDoc,
  useFragment,
} from '@darun/provider-graphql';
import { useMemo } from 'react';
import {
  compareDescriptionBlocks,
  type DescriptionContent,
  type DescriptionList,
  type DescriptionTable,
} from './compareDescriptionBlocks';

type Review = NonNullable<GetProductDescriptionCandidateReviewQuery['productDescriptionCandidateReview']>;
type Snapshot = NonNullable<Review['snapshot']>;
type Paragraph = Snapshot['candidateDocument']['intro'];
type Evidence = Snapshot['evidence'][number];
type Block = NonNullable<ReturnType<typeof compareDescriptionBlocks>[number]['before']>;

const changeLabels = {
  same: '유지',
  format: '서식 변경',
  removed: '삭제',
  added: '추가',
};
const evidenceLabels: Record<string, string> = {
  product_summary: '상품 요약',
  category: '카테고리',
  feature: '등록된 기능 설명',
  tag: '태그',
  link: '등록된 링크',
  screenshot: '스크린샷 메타데이터',
  flow: '등록된 플로 설명',
  research: '검색 결과 스니펫',
};

const quoteLabels = {
  single: '인용',
  start: '인용 시작',
  middle: '인용 계속',
  end: '인용 끝',
};
const sectionBoundaryLabels = { single: '', start: ' 시작', middle: ' 계속', end: ' 끝' };

function ComparisonContent({ content }: { content: DescriptionContent[] }) {
  return (
    <div className="whitespace-pre-line">
      {content.map((part, index) =>
        'list' in part ? (
          <ComparisonList key={index} list={part.list} />
        ) : part.url ? (
          <span key={index}>
            <span className="underline underline-offset-2">{part.text}</span>{' '}
            <span className="text-xs text-dark-600">({part.url})</span>
          </span>
        ) : (
          part.text
        )
      )}
    </div>
  );
}

function ComparisonList({ list }: { list: DescriptionList }) {
  const items = list.items.map(({ content, value }, index) => (
    <li key={index} value={value}>
      <ComparisonContent content={content} />
    </li>
  ));
  return list.ordered ? (
    <ol className="list-decimal pl-5" start={list.start} reversed={list.reversed}>
      {items}
    </ol>
  ) : (
    <ul className="list-disc pl-5">{items}</ul>
  );
}

function ComparisonMedia({ media }: { media: string[] }) {
  return media.map((image, index) => <p key={index}>{image}</p>);
}

function ComparisonTable({ table }: { table: DescriptionTable }) {
  return (
    <div className="overflow-x-auto [overflow-wrap:break-word] [word-break:keep-all]">
      <table className="border-collapse">
        <tbody>
          {table.rows.map((row, rowIndex) => (
            <tr key={rowIndex}>
              {row.map(({ header, colSpan, rowSpan, content, media }, cellIndex) => {
                const Cell = header ? 'th' : 'td';
                return (
                  <Cell
                    key={cellIndex}
                    colSpan={colSpan}
                    rowSpan={rowSpan}
                    className="border border-dark-200 px-2 py-1 text-left align-top"
                  >
                    {!content.length && !media.length && <span className="sr-only">빈칸</span>}
                    <ComparisonContent content={content} />
                    <ComparisonMedia media={media} />
                  </Cell>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function ComparisonBlock({ block }: { block: Block | undefined }) {
  if (!block) return <span className="text-dark-400">—</span>;
  const labels = [block.kind, ...block.quoteBoundaries.map(boundary => quoteLabels[boundary])];
  if (block.section) labels.push(block.section.label + sectionBoundaryLabels[block.section.boundary]);
  return (
    <div className="min-w-0 space-y-1">
      <p className="text-xs font-medium text-dark-600">{labels.join(' · ')}</p>
      {block.list ? <ComparisonList list={block.list} /> : <ComparisonContent content={block.content} />}
      {block.table && <ComparisonTable table={block.table} />}
      <ComparisonMedia media={block.media} />
    </div>
  );
}

function EvidenceDetail({ item }: { item: Evidence }) {
  return (
    <li className="space-y-1 rounded-md border border-dark-200 p-3">
      <p className="font-medium">{evidenceLabels[item.kind] ?? item.kind}</p>
      {item.title && <p>{item.title}</p>}
      {(item.text ?? item.description ?? item.snippet ?? item.alt) && (
        <p className="whitespace-pre-wrap">{item.text ?? item.description ?? item.snippet ?? item.alt}</p>
      )}
      {[item.platform, item.screenType, item.stepCount == null ? null : `${item.stepCount}단계`, item.hostname]
        .filter(Boolean)
        .join(' · ')}
      {!!item.stepCaptions?.length && (
        <ol className="list-decimal space-y-1 pl-5">
          {item.stepCaptions.map((caption, index) => (
            <li key={index}>{caption}</li>
          ))}
        </ol>
      )}
      {item.displayText && <p>{item.displayText}</p>}
      {item.url && <p>{item.url}</p>}
    </li>
  );
}

function ParagraphEvidence({
  paragraph: fragment,
  evidence,
}: {
  paragraph: Paragraph;
  evidence: Map<string, Evidence>;
}) {
  const paragraph = useFragment(ProductDescriptionReviewParagraphFieldsFragmentDoc, fragment);
  if (!paragraph.text) return null;
  return (
    <details className="rounded-md border border-dark-200 p-3">
      <summary className="cursor-pointer whitespace-pre-wrap">{paragraph.text}</summary>
      <div className="mt-2 space-y-2 text-sm">
        {!!paragraph.bullets?.length && (
          <ul className="list-disc space-y-1 pl-5">
            {paragraph.bullets.map((bullet, index) => (
              <li key={index}>{bullet}</li>
            ))}
          </ul>
        )}
        {paragraph.link && (
          <p>
            {paragraph.link.label} · {paragraph.link.url}
          </p>
        )}
        {paragraph.evidenceRefs.length ? (
          <ul className="space-y-2" aria-label="이 문단에 연결된 근거">
            {paragraph.evidenceRefs.map(id => {
              const item = evidence.get(id);
              return item ? (
                <EvidenceDetail key={id} item={item} />
              ) : (
                <li key={id}>저장된 근거에서 찾을 수 없습니다.</li>
              );
            })}
          </ul>
        ) : (
          <p className="text-dark-600">이 문단에 연결된 근거가 없습니다.</p>
        )}
      </div>
    </details>
  );
}

function GenerationEvidence({ snapshot }: { snapshot: Snapshot }) {
  const { candidateDocument: doc } = snapshot;
  const evidence = new Map(snapshot.evidence.map(item => [item.id, item]));
  return (
    <section className="space-y-2" aria-label="생성 당시 문단별 근거">
      <h3 className="font-semibold">생성 당시 문단별 근거</h3>
      <p className="text-xs text-dark-600">후보가 참조한 자료입니다. 자료가 뒷받침하는 범위를 직접 확인해 주세요.</p>
      <ParagraphEvidence paragraph={doc.intro} evidence={evidence} />
      {doc.sections.map(({ title, paragraphs }, index) => (
        <div key={index} className="space-y-2">
          <h4 className="text-sm font-medium">{title}</h4>
          {paragraphs.map((paragraph, position) => (
            <ParagraphEvidence key={position} paragraph={paragraph} evidence={evidence} />
          ))}
        </div>
      ))}
      {doc.recommendedIf.map((paragraph, index) => (
        <ParagraphEvidence key={index} paragraph={paragraph} evidence={evidence} />
      ))}
      <ParagraphEvidence paragraph={doc.closing} evidence={evidence} />
    </section>
  );
}

export function ProductDescriptionCandidateComparison({
  review,
  candidateHtml,
}: {
  review: Review;
  candidateHtml: string;
}) {
  const [changes, baseline] = useMemo(() => {
    const base = review.snapshot?.baseDescriptionHtml;
    return [
      compareDescriptionBlocks(review.currentDescriptionHtml, candidateHtml),
      base != null && base !== review.currentDescriptionHtml ? compareDescriptionBlocks(base, '') : null,
    ] as const;
  }, [review, candidateHtml]);

  return (
    <div className="space-y-4 rounded-lg border border-dark-200 p-4 text-sm [overflow-wrap:anywhere]">
      <section className="space-y-2" aria-label="현재 저장 본문과 후보 비교">
        <h3 className="font-semibold">현재 저장 본문과 후보 비교</h3>
        <div className="hidden grid-cols-2 gap-3 text-xs font-medium text-dark-600 sm:grid" aria-hidden="true">
          <span>현재 저장 본문</span>
          <span>후보 본문</span>
        </div>
        <ol className="space-y-2">
          {changes.map(({ type, before, after }, index) => (
            <li key={index} className="space-y-1 rounded-md border border-dark-200 p-2">
              <p
                className={`text-xs font-semibold ${type === 'removed' ? 'text-destructive' : type === 'added' ? 'text-success' : 'text-muted-foreground'}`}
              >
                {changeLabels[type]}
              </p>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="min-w-0" role="group" aria-label="현재 저장 본문">
                  <p className="text-xs font-medium text-dark-600 sm:hidden" aria-hidden="true">
                    현재 저장 본문
                  </p>
                  <ComparisonBlock block={before} />
                </div>
                <div className="min-w-0" role="group" aria-label="후보 본문">
                  <p className="text-xs font-medium text-dark-600 sm:hidden" aria-hidden="true">
                    후보 본문
                  </p>
                  <ComparisonBlock block={after} />
                </div>
              </div>
            </li>
          ))}
        </ol>
      </section>
      {baseline && (
        <details className="rounded-md border border-dark-200 p-3">
          <summary className="cursor-pointer font-medium">생성 당시 저장 본문</summary>
          <div className="mt-2 space-y-3">
            {baseline.length ? (
              baseline.map(({ before }, index) => <ComparisonBlock key={index} block={before} />)
            ) : (
              <p className="text-dark-600">생성 당시 저장된 본문이 없습니다.</p>
            )}
          </div>
        </details>
      )}
      {review.snapshot ? (
        <GenerationEvidence snapshot={review.snapshot} />
      ) : (
        <p className="text-dark-600">이 후보에 저장된 생성 당시 근거가 없습니다.</p>
      )}
    </div>
  );
}

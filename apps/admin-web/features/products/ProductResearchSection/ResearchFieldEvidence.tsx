import { groupResearchEvidenceAnchors, hasOnlyRepublishedExternalEvidence } from '@darun/products-domain/research';
import { useId, type ReactNode } from 'react';
import { needsFeatureProductReview } from './researchWorkspaceState';

export type ResearchEvidence = {
  anchors?: { sourceId: string; excerpt: string; productScope?: string | null }[];
  evidenceType?: string;
};

export type ResearchSourceComparison = { kind: string; anchors: { sourceId: string; excerpt: string }[] };

export type ResearchFeatureAvailabilityEvidence = {
  stage: string;
  anchor: { sourceId: string; excerpt: string };
  historicalAnchors?: { sourceId: string; excerpt: string }[] | null;
};

export type HeldResearchFeature = ResearchEvidence & {
  name: string;
  availability: ResearchFeatureAvailabilityEvidence | null;
  scopeAnchors?: ResearchEvidence['anchors'] | null;
  sourceComparisons?: ResearchSourceComparison[] | null;
};

export type ResearchSource = { id: string; title: string; url: string; hostname: string; relationToInput?: string };

type ReviewSource = ResearchSource & { targetId: string };

export type ResearchFieldCitation = { targetId: string; label: string; evidence?: ResearchEvidence | null };

function evidenceLabel(type: string | undefined) {
  switch (type) {
    case 'INPUT_HOST':
      return '입력 사이트의 검색 근거';
    case 'SINGLE_EXTERNAL':
      return '외부 호스트 한 곳의 검색 근거';
    case 'MULTIPLE_EXTERNAL':
      return '여러 외부 호스트의 검색 근거';
    case 'NONE':
      return '분류된 검색 근거 없음';
  }
}

function sourceHref(value: string) {
  try {
    const url = new URL(value);
    if ((url.protocol === 'https:' || url.protocol === 'http:') && !url.username && !url.password) {
      return url.href;
    }
  } catch {
    // 주소 형식이 잘못된 출처도 제목과 발췌는 읽을 수 있다.
  }
}

export function ResearchSourceLink({ source }: { source: ResearchSource }) {
  const title = source.title || source.hostname;
  const href = sourceHref(source.url);
  return href ? (
    <a href={href} target="_blank" rel="noreferrer" className="underline">
      {title}
    </a>
  ) : (
    <span>{title}</span>
  );
}

export function ResearchAnchorProductScope({ productScope }: { readonly productScope?: string | null }) {
  if (productScope === 'TARGET') return <p className="mb-1 text-xs font-medium">대상 제품의 발췌</p>;
  if (productScope === 'UNCONFIRMED')
    return <p className="mb-1 text-xs font-medium">어느 제품인지 확인이 필요한 발췌</p>;
  return null;
}

export function ResearchFeatureSourceComparisons({
  id,
  comparisons,
  sources,
  pending,
  children,
}: {
  readonly id: string;
  readonly comparisons: readonly ResearchSourceComparison[];
  readonly sources: ReadonlyMap<string, ResearchSource>;
  readonly pending: boolean;
  readonly children: ReactNode;
}) {
  return (
    <section
      aria-labelledby={id}
      className="flex min-w-0 flex-col gap-3 rounded-md bg-white p-3 text-sm [overflow-wrap:anywhere]"
    >
      <h3 id={id} className="font-medium">
        출처별 설명 비교
      </h3>
      {pending && <p className="font-medium">판단 보류 · 출처별 설명을 확인해 주세요.</p>}
      {comparisons.map(({ kind, anchors }) => (
        <div key={JSON.stringify(anchors.map(({ sourceId, excerpt }) => [sourceId, excerpt]))}>
          <p className="mb-2 font-medium">
            {kind === 'CONFLICT' && '상충 여부를 확인할 발췌'}
            {kind === 'DIFFERENT_CONDITIONS' && '출처에 나온 적용 조건'}
            {kind === 'NEEDS_REVIEW' && '두 발췌의 제품·기능과 적용 조건을 확인해 주세요.'}
          </p>
          <ul className="grid gap-2 sm:grid-cols-2">
            {anchors.map(anchor => {
              const source = sources.get(anchor.sourceId);
              return (
                <li key={anchor.sourceId} className="min-w-0 rounded-md bg-surface-100 p-3">
                  <blockquote className="whitespace-pre-wrap">{anchor.excerpt}</blockquote>
                  {source && (
                    <div className="mt-2 text-xs">
                      <ResearchSourceLink source={source} />
                      <p>{source.url}</p>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      ))}
      {children}
    </section>
  );
}

export function ResearchFeatureConditions({
  id,
  anchors,
  sources,
  children,
}: {
  readonly id: string;
  readonly anchors: NonNullable<ResearchEvidence['anchors']>;
  readonly sources: ReadonlyMap<string, ResearchSource>;
  readonly children: ReactNode;
}) {
  if (!anchors.length) return null;
  return (
    <div className="flex min-w-0 flex-col gap-2 rounded-md bg-white p-3 text-sm [overflow-wrap:anywhere]">
      <p id={id} className="font-medium">
        원문에 나온 요금제·플랫폼 조건
      </p>
      <ul aria-labelledby={id} className="grid gap-2">
        {anchors.map(anchor => {
          const source = sources.get(anchor.sourceId);
          return (
            <li key={`${anchor.sourceId}-${anchor.excerpt}`}>
              <ResearchAnchorProductScope productScope={anchor.productScope} />
              <blockquote className="whitespace-pre-wrap">{anchor.excerpt}</blockquote>
              {source && (
                <div className="flex flex-wrap items-baseline gap-x-2">
                  <ResearchSourceLink source={source} />
                  <span className="text-xs text-dark-600">{source.hostname}</span>
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {children}
    </div>
  );
}

const availabilityLabels: Record<string, string> = {
  PLANNED: '출시 예정 · 출시 확인 필요',
  LIMITED_BETA: '제한 베타 · 정식 출시 확인 필요',
  RELEASED: '정식 출시 근거',
};

export function ResearchFeatureAvailability({
  availability,
  sources,
}: {
  availability?: ResearchFeatureAvailabilityEvidence | null;
  sources: ReadonlyMap<string, ResearchSource>;
}) {
  if (!availability) return null;
  const source = sources.get(availability.anchor.sourceId);
  return (
    <div className="min-w-0 rounded-md bg-white p-3 text-sm text-dark-800 [overflow-wrap:anywhere]">
      <p className="font-semibold">{availabilityLabels[availability.stage] ?? '제공 상태 확인 필요'}</p>
      <blockquote className="my-1 whitespace-pre-wrap">{availability.anchor.excerpt}</blockquote>
      {source && <ResearchSourceLink source={source} />}
      {availability.historicalAnchors?.length ? (
        <details className="mt-2">
          <summary className="cursor-pointer font-medium">이전 제공 상태 근거</summary>
          <ul className="mt-2 space-y-2">
            {availability.historicalAnchors.map(anchor => {
              const archivedSource = sources.get(anchor.sourceId);
              return (
                <li key={`${anchor.sourceId}:${anchor.excerpt}`}>
                  <blockquote className="whitespace-pre-wrap">{anchor.excerpt}</blockquote>
                  {archivedSource && <ResearchSourceLink source={archivedSource} />}
                </li>
              );
            })}
          </ul>
        </details>
      ) : null}
    </div>
  );
}

export function HeldResearchFeatures({
  features,
  sources,
}: {
  features?: HeldResearchFeature[] | null;
  sources: ReadonlyMap<string, ResearchSource>;
}) {
  const id = useId();
  if (!features?.length) return null;
  return (
    <section aria-labelledby={id} className="grid min-w-0 gap-3">
      <h3 id={id} className="font-semibold">
        출시 확인이 필요한 기능
      </h3>
      <ul className="grid gap-3">
        {features.map((feature, index) => {
          const allAnchors = new Map(
            [...(feature.anchors ?? []), ...(feature.scopeAnchors ?? [])].map(anchor => [
              `${anchor.sourceId}:${anchor.excerpt}`,
              anchor,
            ])
          );
          return (
            <li key={index} className="min-w-0 space-y-2 rounded-lg border border-dark-200 p-3">
              <p className="break-words font-medium">{feature.name}</p>
              <ResearchFeatureAvailability availability={feature.availability} sources={sources} />
              {!!feature.sourceComparisons?.length && (
                <ResearchFeatureSourceComparisons
                  id={`${id}-feature-${index}-comparisons`}
                  comparisons={feature.sourceComparisons}
                  sources={sources}
                  pending
                >
                  {null}
                </ResearchFeatureSourceComparisons>
              )}
              <ResearchFieldEvidence
                includeSourceIndexLink={false}
                field={{
                  targetId: `${id}-feature-${index}`,
                  label: feature.name,
                  evidence: { ...feature, anchors: [...allAnchors.values()] },
                }}
                sources={sources}
              >
                {null}
              </ResearchFieldEvidence>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

export function ResearchFieldEvidence({
  field,
  sources,
  children,
  includeSourceIndexLink = true,
}: {
  field: ResearchFieldCitation;
  sources: ReadonlyMap<string, ResearchSource & { targetId?: string }>;
  children: ReactNode;
  includeSourceIndexLink?: boolean;
}) {
  const anchors = field.evidence?.anchors ?? [];
  const groups = groupResearchEvidenceAnchors(anchors, sources);
  const hasRepeatedExcerpt = groups.some(group => group.length > 1);
  let label = evidenceLabel(field.evidence?.evidenceType);
  if (hasRepeatedExcerpt && field.evidence?.evidenceType === 'SINGLE_EXTERNAL') {
    const confirmed = anchors.filter(anchor => anchor.productScope !== 'UNCONFIRMED');
    label = hasOnlyRepublishedExternalEvidence(confirmed, sources) ? '외부 검색 근거 한 건' : '외부 검색 근거';
  }

  return (
    <details className="min-w-0 rounded-lg border border-dark-200 bg-white px-3 py-2 text-sm [overflow-wrap:anywhere]">
      <summary id={field.targetId} className="cursor-pointer font-medium text-dark-800 target:text-dark-950">
        {field.label} 근거
        {needsFeatureProductReview(anchors) && ' · 대상 제품 확인 필요'}
      </summary>
      <div className="mt-3 flex flex-col gap-3 text-dark-700">
        {children}
        {anchors.length === 0 ? (
          <p className="text-xs">연결된 발췌가 없습니다.</p>
        ) : (
          <div className="flex flex-col gap-2 border-t border-dark-200 pt-3">
            <p className="text-xs font-semibold">조사 제안에 연결된 발췌</p>
            {label && <p className="text-xs">{label}</p>}
            <ul className="flex flex-col gap-2">
              {groups.map(group => {
                const first = group[0]!;
                const repeated = group.length > 1;
                return (
                  <li key={JSON.stringify([first.sourceId, first.excerpt])} className="rounded-md bg-surface-100 p-3">
                    {repeated ? (
                      <p className="mb-1 text-xs font-medium">같은 문구가 실린 여러 출처를 한 근거로 묶었습니다.</p>
                    ) : (
                      <ResearchAnchorProductScope productScope={first.productScope} />
                    )}
                    <blockquote className="whitespace-pre-wrap">{first.excerpt}</blockquote>
                    {group.map(anchor => {
                      const source = sources.get(anchor.sourceId);
                      const key = JSON.stringify([anchor.sourceId, anchor.excerpt]);
                      return source ? (
                        <div key={key} className="mt-2 flex flex-col items-start gap-1 text-xs">
                          {repeated && <ResearchAnchorProductScope productScope={anchor.productScope} />}
                          <ResearchSourceLink source={source} />
                          {anchor.excerpt !== first.excerpt && (
                            <details className="self-stretch">
                              <summary className="cursor-pointer underline">
                                {source.title || source.hostname}의 발췌 원문
                              </summary>
                              <p className="mt-1 whitespace-pre-wrap">{anchor.excerpt}</p>
                            </details>
                          )}
                          <p>
                            {source.hostname} · {source.url}
                          </p>
                          {includeSourceIndexLink && source.targetId && (
                            <a
                              href={`#${encodeURIComponent(source.targetId)}`}
                              aria-label={`${source.title || source.hostname}의 인용 필드 보기`}
                              className="underline"
                            >
                              인용 필드 보기
                            </a>
                          )}
                        </div>
                      ) : (
                        <p key={key} className="mt-2 text-xs">
                          연결된 출처를 찾을 수 없습니다.
                        </p>
                      );
                    })}
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </div>
    </details>
  );
}

export function ResearchProposalValues({
  values,
}: {
  values: { label?: string; original?: string | null; current: string }[];
}) {
  const edited = values.some(({ original, current }) => current !== (original ?? ''));
  const columns = edited ? (['original', 'current'] as const) : (['original'] as const);
  return (
    <dl className="flex flex-col gap-2">
      {columns.map(column => (
        <div key={column}>
          <dt className="text-xs font-medium">{column === 'original' ? '조사 제안' : '현재 입력값'}</dt>
          {values.map(value => (
            <dd key={value.label ?? column} className="whitespace-pre-wrap">
              {value.label && <span className="mr-2 text-xs font-medium">{value.label}</span>}
              <span>{value[column] || (column === 'original' ? '제안 없음' : '입력 없음')}</span>
            </dd>
          ))}
        </div>
      ))}
    </dl>
  );
}

export function ResearchSourceList({
  sources,
  fields,
}: {
  sources: ReadonlyMap<string, ReviewSource>;
  fields: ResearchFieldCitation[];
}) {
  if (sources.size === 0) return null;

  return (
    <section className="flex min-w-0 flex-col gap-2 [overflow-wrap:anywhere]">
      <h3 className="text-sm font-semibold text-dark-800">근거 출처</h3>
      <ul className="flex flex-col gap-2 text-xs text-dark-700">
        {Array.from(sources.values(), source => {
          const citingFields = fields.filter(field =>
            field.evidence?.anchors?.some(anchor => anchor.sourceId === source.id)
          );
          return (
            <li
              key={source.id}
              id={source.targetId}
              tabIndex={-1}
              className="rounded-md border border-dark-200 p-2 target:border-dark-600"
            >
              <ResearchSourceLink source={source} /> · {source.hostname}
              {source.relationToInput === 'INPUT_HOST_MATCH' && ' · 입력 사이트와 같은 호스트 또는 하위 호스트'}
              <p>{source.url}</p>
              {citingFields.length > 0 && (
                <ul aria-label="인용한 필드" className="mt-2 flex flex-wrap gap-x-3 gap-y-1">
                  {citingFields.map(field => (
                    <li key={field.targetId}>
                      <a href={`#${encodeURIComponent(field.targetId)}`} className="underline">
                        {field.label} 근거
                      </a>
                    </li>
                  ))}
                </ul>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

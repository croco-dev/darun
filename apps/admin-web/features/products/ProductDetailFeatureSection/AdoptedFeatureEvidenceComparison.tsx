'use client';

import { gql } from '@apollo/client';
import { useQuery } from '@apollo/client/react';
import type { ReactNode } from 'react';
import {
  ResearchAnchorProductScope,
  ResearchSourceLink,
  type ResearchEvidence,
  type ResearchSource,
} from '../ProductResearchSection/ResearchFieldEvidence';

const ADOPTED_EVIDENCE = gql`
  query AdminProductFeatureAdoptedEvidence($slug: String!, $jobId: ID!, $featureId: ID!) {
    adminProductFeatureAdoptedEvidence(slug: $slug, jobId: $jobId, featureId: $featureId) {
      anchors {
        sourceId
        excerpt
        productScope
      }
      sources {
        id
        title
        url
        hostname
      }
    }
  }
`;

type Citation = {
  source: ResearchSource | undefined;
  excerpts: Map<string, string | null | undefined>;
};

function citationsBySource(
  anchors: ResearchEvidence['anchors'],
  sources: ReadonlyMap<string, ResearchSource>,
  round: 'previous' | 'current'
) {
  const citations = new Map<string, Citation>();

  for (const { sourceId, excerpt, productScope } of anchors ?? []) {
    const source = sources.get(sourceId);
    const key = source?.url ? `url:${source.url}` : `${round}:${sourceId}`;
    const citation = citations.get(key) ?? { source, excerpts: new Map<string, string | null | undefined>() };
    const knownScope = citation.excerpts.get(excerpt);
    if (knownScope !== 'UNCONFIRMED') citation.excerpts.set(excerpt, productScope ?? knownScope);
    citations.set(key, citation);
  }

  return citations;
}

function comparisonLabel(previous: Citation, current: Citation) {
  const sameExcerpts =
    previous.excerpts.size === current.excerpts.size &&
    [...previous.excerpts.keys()].every(excerpt => current.excerpts.has(excerpt));
  return sameExcerpts ? '같은 발췌' : '발췌 문구 변경';
}

function EvidenceCard({ label, children }: { readonly label: string; readonly children: ReactNode }) {
  return (
    <li className="space-y-2 rounded-md border border-dark-200 p-2">
      <p className="font-medium">{label}</p>
      {children}
    </li>
  );
}

function EvidenceColumn({ label, citation }: { readonly label: string; readonly citation: Citation }) {
  return (
    <div className="min-w-0">
      <p className="mb-1 text-xs font-medium">{label}</p>
      {citation.source && <ResearchSourceLink source={citation.source} />}
      {[...citation.excerpts].map(([excerpt, productScope]) => (
        <div key={excerpt} className="mt-1">
          <ResearchAnchorProductScope productScope={productScope} />
          <blockquote className="whitespace-pre-wrap">{excerpt}</blockquote>
        </div>
      ))}
    </div>
  );
}

type Evidence = {
  anchors: NonNullable<ResearchEvidence['anchors']>;
  sources: ResearchSource[];
};

export function AdoptedFeatureEvidenceComparison({
  slug,
  jobId,
  featureId,
  proposal,
  sources,
}: {
  readonly slug: string;
  readonly jobId: string;
  readonly featureId: string;
  readonly proposal: ResearchEvidence;
  readonly sources: ReadonlyMap<string, ResearchSource>;
}) {
  const { data, error, loading } = useQuery<
    { adminProductFeatureAdoptedEvidence: Evidence | null },
    { slug: string; jobId: string; featureId: string }
  >(ADOPTED_EVIDENCE, { variables: { slug, jobId, featureId }, fetchPolicy: 'no-cache' });
  const adopted = data?.adminProductFeatureAdoptedEvidence;
  if (loading) return <output className="block text-sm">이전에 채택한 발췌를 불러오는 중입니다.</output>;
  if (error) return <output className="block text-sm">이전에 채택한 발췌를 불러오지 못했습니다.</output>;
  if (!adopted?.anchors.length) return <p className="text-sm">이 기능에 이전에 채택한 발췌가 없습니다.</p>;

  const previous = citationsBySource(
    adopted.anchors,
    new Map(adopted.sources.map(source => [source.id, source])),
    'previous'
  );
  const current = citationsBySource(proposal.anchors, sources, 'current');
  const currentUrls = new Set([...sources.values()].map(source => source.url));
  const matched = [...previous].flatMap(([key, oldCitation]) => {
    const newCitation = current.get(key);
    return newCitation ? [{ key, oldCitation, newCitation }] : [];
  });
  const previousOnly = [...previous].filter(([key]) => !current.has(key));
  const currentOnly = [...current].filter(([key]) => !previous.has(key));

  return (
    <section aria-label="채택 발췌와 이번 제안 비교" className="min-w-0 space-y-2 text-sm [overflow-wrap:anywhere]">
      <h3 className="font-medium">채택 발췌와 이번 제안 비교</h3>
      {matched.length > 0 && (
        <ul className="grid gap-2">
          {matched.map(({ key, oldCitation, newCitation }) => (
            <EvidenceCard key={key} label={comparisonLabel(oldCitation, newCitation)}>
              <div className="grid gap-2 sm:grid-cols-2">
                <EvidenceColumn label="이전에 채택한 발췌" citation={oldCitation} />
                <EvidenceColumn label="이번 제안의 발췌" citation={newCitation} />
              </div>
            </EvidenceCard>
          ))}
        </ul>
      )}
      {(previousOnly.length > 0 || currentOnly.length > 0) && (
        <div className="grid items-start gap-2 sm:grid-cols-2">
          {previousOnly.length > 0 && (
            <ul aria-label="이전 발췌" className="grid min-w-0 gap-2">
              {previousOnly.map(([key, citation]) => (
                <EvidenceCard
                  key={key}
                  label={
                    currentUrls.has(citation.source?.url ?? '')
                      ? '이번 제안에서 인용하지 않음'
                      : '이번 검색에서 찾지 못한 근거'
                  }
                >
                  <EvidenceColumn label="이전에 채택한 발췌" citation={citation} />
                </EvidenceCard>
              ))}
            </ul>
          )}
          {currentOnly.length > 0 && (
            <ul aria-label="이번 발췌" className="grid min-w-0 gap-2 sm:col-start-2">
              {currentOnly.map(([key, citation]) => (
                <EvidenceCard key={key} label="새 근거">
                  <EvidenceColumn label="이번 제안의 발췌" citation={citation} />
                </EvidenceCard>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}

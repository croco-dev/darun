import type { DocumentNode } from '@apollo/client';
import {
  AdminProductFeatureResearchWorkspaceDocument,
  ProductResearchJobWorkspaceDocument,
} from '@darun/provider-graphql';
import { expect, it, vi } from 'vitest';
import { container } from '../app/container';
import { ResearchProductScopeUnavailableError } from '../features/products/researchProductScopeSchemaCompatibility';

const anchor = { sourceId: 'source-1', excerpt: '기존 연구 발췌' };
type Job = {
  id: string;
  result: {
    promptVersion: string;
    heldFeatures?: null;
    features: {
      anchors: Array<typeof anchor & { productScope?: string | null }>;
      scopeAnchors?: (typeof anchor)[] | null;
      sourceComparisons?: { kind: string; anchors: (typeof anchor)[] }[];
      availability?: null;
    }[];
  };
};
const queries: {
  operation: string;
  query: DocumentNode;
  variables: Record<string, string>;
  response: (job: Job) => unknown;
}[] = [
  {
    operation: 'ProductResearchJobWorkspace',
    query: ProductResearchJobWorkspaceDocument,
    variables: { id: 'job-1' },
    response: job => ({ productResearchJob: job }),
  },
  {
    operation: 'AdminProductFeatureResearchWorkspace',
    query: AdminProductFeatureResearchWorkspaceDocument,
    variables: { slug: 'mail', jobId: 'job-1' },
    response: job => ({ adminProductFeatureResearch: { canApply: true, job } }),
  },
];

const versions = ['research-v2', 'research-v3'];

it.each(queries.flatMap(query => versions.map(promptVersion => ({ ...query, promptVersion }))))(
  '$operation 조회는 배포 중 $promptVersion 근거의 기본 선택을 보존한다',
  async fixture => {
    const job: Job = {
      id: 'job-1',
      result: { promptVersion: fixture.promptVersion, features: [{ anchors: [anchor] }] },
    };
    const legacyJob: Job = {
      ...job,
      result: {
        ...job.result,
        heldFeatures: null,
        features: [
          {
            anchors: [{ ...anchor, productScope: null }],
            availability: null,
            ...(fixture.operation === 'ProductResearchJobWorkspace' ? { scopeAnchors: null } : {}),
          },
        ],
      },
    };
    const upgradedJob: Job = {
      ...job,
      result: { ...job.result, features: [{ anchors: [{ ...anchor, productScope: 'TARGET' }] }] },
    };
    let upgraded = false;
    const fetch = vi.fn<typeof globalThis.fetch>().mockImplementation(async (_url, init) => {
      if (typeof init?.body !== 'string') throw new Error('Expected a JSON request body');
      const { operationName, query, variables } = JSON.parse(init.body);
      expect(operationName).toBe(fixture.operation);
      expect(variables).toEqual(fixture.variables);
      if (query.includes('productScope')) {
        if (upgraded) return Response.json({ data: fixture.response(upgradedJob) });
        return Response.json(
          {
            errors: [
              {
                message: 'Cannot query field "productScope" on type "ResearchAnchorGraph".',
                extensions: { code: 'GRAPHQL_VALIDATION_FAILED' },
              },
              {
                message: 'Cannot query field "availability" on type "ResearchFeatureGraph".',
                extensions: { code: 'GRAPHQL_VALIDATION_FAILED' },
              },
              {
                message: 'Cannot query field "heldFeatures" on type "ProductResearchDraftGraph".',
                extensions: { code: 'GRAPHQL_VALIDATION_FAILED' },
              },
              ...(fixture.operation === 'ProductResearchJobWorkspace'
                ? [
                    {
                      message: 'Cannot query field "scopeAnchors" on type "ResearchFeatureGraph".',
                      extensions: { code: 'GRAPHQL_VALIDATION_FAILED' },
                    },
                  ]
                : []),
            ],
          },
          { status: 400 }
        );
      }
      expect(query).toContain('excerpt');
      expect(query).not.toContain('scopeAnchors');
      expect(query).not.toContain('availability');
      expect(query).not.toContain('heldFeatures');
      expect(query).toContain('promptVersion');
      return Response.json({ data: fixture.response(job) });
    });
    vi.stubGlobal('fetch', fetch);
    try {
      const read = () =>
        container.apolloClient.query({
          query: fixture.query,
          variables: fixture.variables,
          fetchPolicy: 'no-cache',
        });
      if (fixture.promptVersion === 'research-v2') {
        expect((await read()).data).toEqual(fixture.response(legacyJob));
      } else {
        await expect(read()).rejects.toThrow(ResearchProductScopeUnavailableError);
      }
      expect(fetch).toHaveBeenCalledTimes(2);
      upgraded = true;
      expect((await read()).data).toEqual(fixture.response(upgradedJob));
      expect(fetch).toHaveBeenCalledTimes(3);
    } finally {
      vi.unstubAllGlobals();
    }
  }
);

const availabilityVersions = ['research-v4', 'research-v5', 'research-v6'];
it.each(queries.flatMap(query => availabilityVersions.map(promptVersion => ({ ...query, promptVersion }))))(
  '$operation 조회는 이전 API에서 $promptVersion 제공 상태를 안전하게 처리한다',
  async fixture => {
    const job: Job = {
      id: 'job-1',
      result: {
        promptVersion: fixture.promptVersion,
        features: [
          {
            anchors: [{ ...anchor, productScope: 'TARGET' }],
            ...(fixture.operation === 'ProductResearchJobWorkspace'
              ? {
                  scopeAnchors: [],
                  ...(fixture.promptVersion === 'research-v5'
                    ? {
                        sourceComparisons: [
                          { kind: 'CONFLICT', anchors: [anchor, { ...anchor, sourceId: 'source-2' }] },
                        ],
                      }
                    : {}),
                }
              : {}),
          },
        ],
      },
    };
    const fetch = vi.fn<typeof globalThis.fetch>().mockImplementation(async (_url, init) => {
      if (typeof init?.body !== 'string') throw new Error('Expected a JSON request body');
      const { query } = JSON.parse(init.body);
      expect(query).toContain('productScope');
      if (query.includes('availability') || query.includes('heldFeatures')) {
        return Response.json(
          {
            errors: [
              {
                message: 'Cannot query field "availability" on type "ResearchFeatureGraph".',
                extensions: { code: 'GRAPHQL_VALIDATION_FAILED' },
              },
              {
                message: 'Cannot query field "heldFeatures" on type "ProductResearchDraftGraph".',
                extensions: { code: 'GRAPHQL_VALIDATION_FAILED' },
              },
            ],
          },
          { status: 400 }
        );
      }
      return Response.json({ data: fixture.response(job) });
    });
    vi.stubGlobal('fetch', fetch);
    try {
      const read = container.apolloClient.query({
        query: fixture.query,
        variables: fixture.variables,
        fetchPolicy: 'no-cache',
      });
      if (fixture.promptVersion === 'research-v6') {
        await expect(read).rejects.toThrow(ResearchProductScopeUnavailableError);
      } else {
        expect((await read).data).toEqual(
          fixture.response({
            ...job,
            result: {
              ...job.result,
              heldFeatures: null,
              features: [{ ...job.result.features[0]!, availability: null }],
            },
          })
        );
      }
      expect(fetch).toHaveBeenCalledTimes(2);
    } finally {
      vi.unstubAllGlobals();
    }
  }
);

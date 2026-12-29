import { productMentionHref } from '@darun/magazines-shell/mentions';
import { createServer } from 'node:http';
import type { ServerResponse } from 'node:http';
import { publicWorkExamples } from './work-examples-fixture';

const screenshots = Array.from({ length: 3 }, (_, index) => ({
  __typename: 'Screenshot',
  id: `touch-photo-${index}`,
  imageUrl: `/images/default-product-icon.svg?touch=${index}`,
  imageAlt: `Touch preview ${index + 1}`,
}));
const nativeTouchProduct = {
  __typename: 'Product',
  id: 'touch-product',
  publishedAt: '2025-01-01T00:00:00.000Z',
  slug: 'figma-e2e',
  name: 'Figma E2E',
  summary: 'Native touch scrolling fixture',
  description: '<h2>Overview</h2><p>Native scrolling with product photos and features.</p>',
  logoUrl: '/images/default-product-icon.svg',
  featureComparison: [],
  tags: Array.from({ length: 8 }, (_, index) => ({
    __typename: 'Tag',
    id: `touch-tag-${index}`,
    name: index === 0 ? '생산성' : `Tag ${index}`,
  })),
  screenshots,
  features: [
    {
      __typename: 'Feature',
      id: 'touch-feature',
      name: 'Touch feature',
      emoji: '📷',
      summary: 'Feature screenshots',
      screenshots: screenshots.map(photo => ({
        ...photo,
        __typename: 'FeatureScreenshot',
        imageAlt: photo.imageAlt.replace('Touch preview', 'Feature preview'),
      })),
    },
  ],
  links: [],
  alternatives: [],
  alternativeDetails: [],
  hasAlternatives: false,
  ownedCompany: null,
  voteCount: 0,
};

const companyRead = Promise.withResolvers<void>();
const comparisonOptionsRead = Promise.withResolvers<void>();
const homeScenarios = [
  'count-delayed-error',
  'count-zero',
  'count-positive',
  'category-error',
  'archive-legacy',
  'discovery-legacy',
  'archive-unavailable',
  'actions-empty',
  'actions-unavailable',
  'features-empty',
  'features-unavailable',
  'features-ended',
  'work-examples-trello-hidden',
  'work-examples-tools-hidden',
  'work-examples-unavailable',
  'goals-delayed',
  'goals-service-hidden',
  'goals-magazine-deleted',
  'goals-empty',
  'goals-unavailable',
] as const;
let homeScenario: (typeof homeScenarios)[number] | 'count-error' = 'count-positive';
const heldProductCounts = new Set<ServerResponse>();
const heldGoalReads = new Set<() => void>();
const countErrorResponse = JSON.stringify({ data: null, errors: [{ message: 'Fixture count unavailable' }] });

function visibleWorkExamples(kind: string | undefined) {
  return publicWorkExamples.filter(
    example =>
      example.kind === kind &&
      homeScenario !== 'work-examples-tools-hidden' &&
      (homeScenario !== 'work-examples-trello-hidden' || example.productSlug !== 'trello')
  );
}

function applyHomeScenario(scenario: string): number {
  if (scenario === 'release-count') {
    homeScenario = 'count-error';
    const hadPendingCount = heldProductCounts.size > 0;
    for (const countResponse of heldProductCounts) countResponse.end(countErrorResponse);
    heldProductCounts.clear();
    return hadPendingCount ? 204 : 409;
  }

  const selected = homeScenarios.find(value => value === scenario);
  if (!selected) return 404;
  homeScenario = selected;
  for (const release of heldGoalReads) release();
  heldGoalReads.clear();
  return 204;
}

const goalResources = {
  TEAM_WIKI: [
    {
      kind: 'SERVICE',
      slug: 'figma-e2e',
      title: 'Figma E2E',
      ko: '새 팀원을 위한 위키 화면을 함께 설계해 보세요.',
      en: 'Design a wiki for new teammates together.',
    },
    {
      kind: 'MAGAZINE',
      slug: 'service-magazine-fixture',
      title: '팀 협업 도구 사용기',
      ko: '팀 자료와 피드백을 한곳에 모은 과정을 소개합니다.',
      en: 'See how a team brought its files and feedback together.',
    },
    {
      kind: 'VISUAL_GUIDE',
      slug: 'wiki-onboarding',
      title: '팀 위키 첫 화면 모음',
      ko: '처음 보는 팀원이 원하는 문서를 찾는 흐름을 살펴보세요.',
      en: 'See how new teammates find the right document.',
    },
  ],
  PROJECT_PLANNING: [
    {
      kind: 'SERVICE',
      slug: 'trello',
      title: 'Trello',
      ko: '보드에서 작업 순서와 진행 상황을 한눈에 확인할 수 있습니다.',
      en: 'See the order and progress of project tasks on one board.',
    },
  ],
  CUSTOMER_SUPPORT: [
    {
      kind: 'SERVICE',
      slug: 'github',
      title: 'GitHub',
      ko: '반복되는 문의를 이슈에 기록해 답변을 한곳에 모을 수 있습니다.',
      en: 'Keep recurring support questions and answers together in issues.',
    },
  ],
} as const;

const homeCategory = {
  __typename: 'Category',
  id: 'home-productivity',
  slug: 'productivity',
  labelKo: '생산성 도구',
  labelEn: 'Productivity tools',
};
const designCategory = {
  __typename: 'Category',
  id: 'design',
  slug: 'design-tools',
  labelKo: '디자인 도구',
  labelEn: 'Design tools',
};
const discoveryCategories = [
  homeCategory,
  designCategory,
  { __typename: 'Category', id: 'empty', slug: 'empty-tools', labelKo: '빈 카테고리', labelEn: 'Empty category' },
];
const directoryCategories = [
  homeCategory,
  designCategory,
  ...Array.from({ length: 8 }, (_, index) => ({
    __typename: 'Category',
    id: `directory-id-${index + 3}`,
    slug: `directory-${index + 3}`,
    labelKo: `분류 ${index + 3}`,
    labelEn: `Category ${index + 3}`,
  })),
];
const canonicalFixtureTag = { __typename: 'PublicProductTag', id: 'touch-tag-0', name: '생산성' };
const homeRecentProduct = { ...nativeTouchProduct, id: 'home-recent', slug: 'recent-fixture', name: 'Recent Fixture' };
const compareProduct = {
  ...nativeTouchProduct,
  id: 'compare-product',
  slug: 'compare-fixture',
  name: 'Collaboration and Project Planning Workspace for Distributed Product Teams',
  summary: 'Overview of a shared workspace for planning releases and coordinating product design across teams.',
  logoUrl: null,
  voteCount: null,
};
function linkedCompareProduct(slug: string | undefined, locale: string | undefined) {
  const left = slug === 'linked-editor';
  if (slug === 'unavailable-compare') return { ...compareProduct, slug, featureComparison: null };
  if (!left && slug !== 'linked-workspace') return getFixtureProduct(slug);
  const ko = locale === 'ko';
  const history = {
    __typename: 'ProductFeatureComparison',
    criterionId: 'history',
    label: ko ? '버전 기록' : 'Version history',
    definition: ko ? '이전 문서 상태 확인' : 'Access to previous document states',
    features: left
      ? [
          { __typename: 'ComparedProductFeature', id: 'history-a', name: 'Activity log', summary: 'Shows named edits' },
          {
            __typename: 'ComparedProductFeature',
            id: 'history-b',
            name: 'Restore',
            summary: 'Reopens older documents',
          },
        ]
      : [{ __typename: 'ComparedProductFeature', id: 'history-c', name: 'Snapshots', summary: 'Saves a daily copy' }],
  };
  const exportCriterion = {
    __typename: 'ProductFeatureComparison',
    criterionId: 'export',
    label: ko ? '내보내기' : 'Export',
    definition: ko ? '파일로 내려받기' : 'Download as a file',
    features: [
      { __typename: 'ComparedProductFeature', id: 'export-a', name: 'Download', summary: 'Exports PDF | CSV' },
    ],
  };
  const review = {
    __typename: 'ProductFeatureComparison',
    criterionId: 'review',
    label: ko ? '문서 승인' : 'Document approval',
    definition: ko ? '발행 전 승인 요청' : 'Request approval before publishing',
    features: [
      {
        __typename: 'ComparedProductFeature',
        id: 'review-c',
        name: 'Approval queue',
        summary: 'Routes edits for approval',
      },
    ],
  };
  return {
    ...nativeTouchProduct,
    id: slug,
    slug,
    name: left ? 'Linked Editor' : 'Linked Workspace',
    voteCount: 7,
    featureComparison: left ? [history, exportCriterion] : [history, review],
  };
}

function discoveryProduct(slug: string, locale: string, criterionId: string) {
  const { id, name, featureComparison } = linkedCompareProduct(slug, locale);
  return {
    id,
    slug,
    name,
    __typename: 'ProductForFeatureCriterion',
    features: featureComparison?.find(row => row.criterionId === criterionId)?.features ?? [],
  };
}

const alternativeFixture = {
  ...nativeTouchProduct,
  id: 'manual-alternative-fixture',
  slug: 'manual-alternative-fixture',
};
const legacyAlternativeFixture = {
  ...nativeTouchProduct,
  id: 'legacy-alternative-fixture',
  slug: 'legacy-alternative-fixture',
  alternatives: [homeRecentProduct],
};
const homeCategoryProducts = {
  __typename: 'ProductConnection',
  totalCount: 1,
  edges: [{ __typename: 'ProductEdge', node: nativeTouchProduct }],
  pageInfo: { __typename: 'PageInfo', hasNextPage: false, endCursor: null },
};
// Enough services for several rows, with one published after the others.
const directoryProducts = {
  ...homeCategoryProducts,
  totalCount: 10,
  edges: Array.from({ length: 10 }, (_, index) => ({
    __typename: 'ProductEdge',
    node: {
      ...nativeTouchProduct,
      id: `directory-service-${index}`,
      slug: `directory-service-${index}`,
      name: `Directory service ${index}`,
      publishedAt: index === 0 ? '2025-01-01T00:00:00.000Z' : '2024-01-01T00:00:00.000Z',
    },
  })),
};
const delayedCompany = {
  id: 'delayed-company',
  name: 'Delayed Company',
  type: '',
  address: '',
  startAt: null,
};
const productWithDesignatedLink = {
  ...nativeTouchProduct,
  slug: 'product-link-roles',
  links: [
    {
      __typename: 'Link',
      id: 'legacy-link',
      title: '공식 홈페이지',
      link: 'https://example.com/home',
      displayLink: '',
      iconUrl: '//third-party.example/legacy-icon.svg',
      isPrimary: false,
      role: null,
    },
    {
      __typename: 'Link',
      id: 'docs-link',
      title: '',
      link: 'https://example.com/docs',
      displayLink: '',
      iconUrl:
        'https://res.cloudinary.com/dqddtkvmb/image/upload/v1709304777/images/icons/links/pvjgv9btsktstjkoarrl.svg',
      isPrimary: true,
      role: 'documentation',
    },
    {
      __typename: 'Link',
      id: 'official-link',
      title: 'Linear 공식 사이트',
      link: 'https://example.com/visit',
      displayLink: '',
      iconUrl: 'https://research-logo.example/linear.png',
      isPrimary: false,
      role: 'official',
    },
  ],
};

const galleryProduct = {
  ...nativeTouchProduct,
  id: 'gallery-fixture',
  slug: 'gallery-fixture',
  screenshots: ['wide', 'tall'].map(shape => ({
    __typename: 'Screenshot',
    id: `gallery-${shape}`,
    imageUrl: `/images/gallery-${shape}.png`,
    imageAlt: `Gallery ${shape}`,
  })),
};

function getFixtureProduct(slug?: string) {
  if (slug === galleryProduct.slug) return galleryProduct;
  if (slug === homeRecentProduct.slug) return homeRecentProduct;
  if (slug === compareProduct.slug) return compareProduct;
  if (slug === 'stalled-compare') return { ...compareProduct, slug };
  if (slug === 'legacy-compare') return { ...compareProduct, slug };
  if (slug === alternativeFixture.slug) return alternativeFixture;
  if (slug === legacyAlternativeFixture.slug) return legacyAlternativeFixture;
  if (slug === productWithDesignatedLink.slug) return productWithDesignatedLink;
  if (slug === 'company-peer' || slug === 'company-anchor' || slug === 'company-retry') {
    return {
      ...nativeTouchProduct,
      slug,
      id: slug,
      name: slug === 'company-peer' ? 'Company Peer' : 'Company Anchor',
      ownedCompany: { __typename: 'Company', id: 'related-company', name: 'Fixture Studio' },
    };
  }
  return nativeTouchProduct;
}

// Both SSR and browser reads use this loopback-only fixture. No database or external API is involved.
createServer((request, response) => {
  if (request.method === 'POST' && request.url?.startsWith('/home-scenario/')) {
    const scenario = request.url.slice('/home-scenario/'.length);
    response.writeHead(applyHomeScenario(scenario)).end();
    return;
  }
  if (request.url === '/release-company' && request.method === 'POST') {
    companyRead.resolve();
    response.writeHead(204).end();
    return;
  }
  if (request.url === '/release-comparison-options' && request.method === 'POST') {
    comparisonOptionsRead.resolve();
    response.writeHead(204).end();
    return;
  }
  if (request.url?.split('?')[0] === '/monitoring') {
    // Answering before the whole report has arrived can reset the connection of a large one.
    request.resume().on('end', () => response.writeHead(200, { 'Content-Type': 'application/json' }).end('{}'));
    return;
  }
  response.setHeader('Access-Control-Allow-Origin', 'http://localhost:16471');
  response.setHeader('Access-Control-Allow-Headers', 'content-type');
  if (request.method === 'OPTIONS') {
    response.writeHead(204).end();
    return;
  }
  let body = '';
  request.on('data', chunk => (body += chunk));
  request.on('end', async () => {
    const { operationName, query, variables } = body ? JSON.parse(body) : {};
    response.setHeader('Content-Type', 'application/json');
    if (operationName === 'ProductDiscontinuationNoticeOnDetail') {
      const confirmed = variables.slug === 'closed-service';
      const notice =
        confirmed || variables.slug === 'closed-without-successor'
          ? {
              name: 'Orbit Classic',
              endedOn: '2026-11-30',
              officialUrl: 'https://example.com/orbit-closure',
              successor: confirmed ? { slug: 'figma-e2e', name: 'Orbit Next' } : null,
              alternatives: [{ slug: 'recent-fixture', name: 'Another tool' }],
            }
          : null;
      response.end(JSON.stringify({ data: { productDiscontinuationNotice: notice } }));
      return;
    }
    if (operationName === 'SearchDiscontinuationNotices') {
      const notices = variables.query === 'Orbit Classic' ? [{ slug: 'closed-service', name: 'Orbit Classic' }] : [];
      response.end(JSON.stringify({ data: { searchProductDiscontinuationNotices: notices } }));
      return;
    }
    if (
      [
        'closed-service',
        'closed-without-successor',
        'withdrawn-notice',
        'paused-service',
        'unpublished-service',
      ].includes(variables?.slug)
    ) {
      response.end(JSON.stringify({ data: { productBySlug: null } }));
      return;
    }
    if (
      operationName === 'PublicHomeGoalResourcesOnGoalPage' ||
      operationName === 'PublicHomeGoalResourceSlugsOnHomePage'
    ) {
      const goal: unknown = variables?.goal;
      if (goal !== 'TEAM_WIKI' && goal !== 'PROJECT_PLANNING' && goal !== 'CUSTOMER_SUPPORT') {
        response.end(JSON.stringify({ errors: [{ message: 'Unknown fixture goal' }] }));
        return;
      }
      const send = () => {
        if (homeScenario === 'goals-unavailable') {
          response.end(JSON.stringify({ errors: [{ message: 'Fixture goal resources unavailable' }] }));
          return;
        }
        const publicHomeGoalResources = goalResources[goal]
          .filter(
            ({ kind }) =>
              homeScenario !== 'goals-empty' &&
              (homeScenario !== 'goals-service-hidden' || kind !== 'SERVICE') &&
              (homeScenario !== 'goals-magazine-deleted' || kind === 'VISUAL_GUIDE')
          )
          .map(({ kind, slug, title, ko, en }) => ({
            kind,
            slug,
            title,
            reason: variables?.locale === 'en' ? en : ko,
          }));
        response.end(JSON.stringify({ data: { publicHomeGoalResources } }));
      };
      if (homeScenario === 'goals-delayed') {
        heldGoalReads.add(send);
        response.once('close', () => heldGoalReads.delete(send));
      } else {
        send();
      }
      return;
    }
    if (operationName === 'PublicWorkExamplesOnDiscovery') {
      if (homeScenario === 'work-examples-unavailable') {
        response.end(JSON.stringify({ errors: [{ message: 'Fixture examples unavailable' }] }));
        return;
      }
      response.end(JSON.stringify({ data: { publicWorkExamples: visibleWorkExamples(variables?.kind) } }));
      return;
    }
    if (operationName === 'CompanionProductsOnProductDetail') {
      const companionProducts =
        variables?.slug === 'companion-fixture'
          ? [
              {
                productId: 'companion-a',
                name: 'Notes',
                slug: 'notes',
                context: '녹취 후 회의록 정리',
                integrationDetails: null,
              },
              {
                productId: 'companion-b',
                name: 'Tasks',
                slug: 'tasks',
                context: '회의 결과로 작업 만들기',
                integrationDetails: '회의록에서 작업을 보냅니다.',
              },
            ]
          : [];
      response.end(JSON.stringify({ data: { companionProducts } }));
      return;
    }
    if (operationName === 'ProductRelatedMagazines') {
      response.end(
        JSON.stringify({
          data: {
            publishedMagazines: {
              edges: [],
              pageInfo: { hasNextPage: false, endCursor: null },
            },
          },
        })
      );
      return;
    }
    if (
      variables?.slug === 'service-magazine-fixture' &&
      ['MagazineBySlugOnMagazinePageMetadata', 'MagazineBySlugOnInfoSection'].includes(operationName)
    ) {
      if (homeScenario === 'goals-magazine-deleted' || homeScenario === 'goals-empty') {
        response.end(JSON.stringify({ data: { magazineBySlug: null } }));
        return;
      }
      response.end(
        JSON.stringify({
          data: {
            magazineBySlug: {
              __typename: 'Magazine',
              id: 'service-magazine-fixture',
              title: '팀 협업 도구 사용기',
              summary: '파일과 피드백을 정리한 방법을 소개합니다.',
              backgroundImageUrl: null,
              publishedAt: '2026-12-06T00:00:00.000Z',
              updatedAt: null,
              content: `<p><a href="${productMentionHref('service-magazine-fixture', 'touch-product')}">협업 도구</a>를 써 본 기록입니다.</p>`,
              author: null,
              featuredProducts: [nativeTouchProduct],
            },
          },
        })
      );
      return;
    }
    if (operationName === 'MagazineAnswersForReaders') {
      response.end(JSON.stringify({ data: { magazineAnswers: [] } }));
      return;
    }
    if (operationName === 'ProductBySlugOnHasMigrationInfo') {
      response.end(
        JSON.stringify({ data: { productBySlug: { __typename: 'Product', id: 'source', migrationAlternatives: [] } } })
      );
      return;
    }
    if (operationName === 'OtherCompanyProducts') {
      if (variables?.slug === 'company-retry') {
        response.end(JSON.stringify({ errors: [{ message: 'Fixture peer lookup unavailable' }] }));
        return;
      }
      const products =
        variables?.slug === 'company-anchor' && variables?.companyId === 'related-company'
          ? [
              {
                __typename: 'Product',
                id: 'company-peer',
                slug: 'company-peer',
                name: variables.locale === 'ko' ? '같은 운영사 서비스' : 'Company Peer',
                summary: variables.locale === 'ko' ? '같은 회사에서 만든 서비스입니다.' : 'Built by the same company.',
                logoUrl: '/images/default-product-icon.svg',
                tags: [],
              },
            ]
          : [];
      response.end(JSON.stringify({ data: { otherCompanyProducts: products } }));
      return;
    }
    if (variables?.slug === legacyAlternativeFixture.slug) {
      if (/\balternativeDetails\s*\{/.test(query ?? '')) {
        response.writeHead(400).end(
          JSON.stringify({
            errors: [
              {
                message: 'Cannot query field "alternativeDetails" on type "Product". Did you mean "alternatives"?',
                extensions: { code: 'GRAPHQL_VALIDATION_FAILED' },
              },
            ],
          })
        );
        return;
      }
      if (/\balternativeDetails\s*:\s*alternatives\s*\{/.test(query ?? '')) {
        response.end(
          JSON.stringify({
            data: {
              productBySlug: { ...legacyAlternativeFixture, alternativeDetails: legacyAlternativeFixture.alternatives },
            },
          })
        );
        return;
      }
    }
    if (/\bfeatureComparison\s*\{/.test(query ?? '')) {
      const slugs = [variables?.slug, variables?.slug1, variables?.slug2];
      // The caller closes this fixture connection when the optional deadline expires.
      if (slugs.includes('stalled-compare')) return;
      if (slugs.includes('legacy-compare')) {
        response.writeHead(400).end(
          JSON.stringify({
            errors: [
              {
                message: 'Cannot query field "featureComparison" on type "Product".',
                extensions: { code: 'GRAPHQL_VALIDATION_FAILED' },
              },
            ],
          })
        );
        return;
      }
    }
    if (operationName === 'ProductComparisonColumn' || operationName === 'ComparedFeatureOriginals') {
      if (variables.slug === 'legacy-compare') {
        response.writeHead(400).end(
          JSON.stringify({
            errors: [
              {
                message: 'Cannot query field "features" on type "Product".',
                extensions: { code: 'GRAPHQL_VALIDATION_FAILED' },
              },
            ],
          })
        );
        return;
      }
      response.end(JSON.stringify({ data: { productBySlug: linkedCompareProduct(variables.slug, variables.locale) } }));
      return;
    }
    if (operationName === 'ComparableProductAlternatives') {
      if (variables.slug === 'legacy-compare') {
        await comparisonOptionsRead.promise;
        response.writeHead(400).end(
          JSON.stringify({
            errors: [
              {
                message: 'Cannot query field "features" on type "Product".',
                extensions: { code: 'GRAPHQL_VALIDATION_FAILED' },
              },
            ],
          })
        );
        return;
      }
      // Switch candidates come only from admin picks; automatic recommendations are not asked for.
      if (!/alternativeDetails\s*\(\s*manualOnly:\s*true\s*\)/.test(query ?? '')) {
        response.end(JSON.stringify({ errors: [{ message: 'Fixture automatic recommendations unavailable' }] }));
        return;
      }
      // Compare Fixture is picked for Linked Editor but shares no comparison criterion with it.
      const alternatives: Record<string, string[]> = {
        'linked-editor': ['linked-workspace', 'recent-fixture', 'compare-fixture'],
        'linked-workspace': ['linked-editor', 'recent-fixture'],
      };
      const slugs = alternatives[variables.slug] ?? [];
      response.end(
        JSON.stringify({
          data: {
            productBySlug: {
              ...linkedCompareProduct(variables.slug, variables.locale),
              alternativeDetails: slugs.map(slug => ({
                __typename: 'ProductAlternative',
                product: linkedCompareProduct(slug, variables.locale),
              })),
            },
          },
        })
      );
      return;
    }
    if (operationName === 'ProductFeaturesForComparison') {
      const project = (slug: string) => ({
        __typename: 'Product',
        featureComparison: linkedCompareProduct(slug, variables.locale).featureComparison ?? null,
      });
      response.end(JSON.stringify({ data: { first: project(variables.slug1), second: project(variables.slug2) } }));
      return;
    }
    if (operationName === 'ProductsForCompare') {
      response.end(
        JSON.stringify({
          data: {
            product1: linkedCompareProduct(variables.slug1, variables.locale),
            product2: linkedCompareProduct(variables.slug2, variables.locale),
          },
        })
      );
      return;
    }
    if (operationName === 'CompareProductOnMarkdown') {
      response.end(JSON.stringify({ data: { productBySlug: linkedCompareProduct(variables.slug, variables.locale) } }));
      return;
    }
    if (operationName === 'ProductVoteCount' && variables.slug === compareProduct.slug) {
      response.end(
        JSON.stringify({
          data: { productBySlug: { ...compareProduct, voteCount: 17 } },
        })
      );
      return;
    }
    if (operationName === 'RecentProductsForArchive') {
      if (homeScenario === 'archive-legacy') {
        response.writeHead(400).end(
          JSON.stringify({
            errors: [
              {
                message: 'Cannot query field "recentProductsPage" on type "Query". Did you mean "recentProducts"?',
                extensions: { code: 'GRAPHQL_VALIDATION_FAILED' },
              },
            ],
          })
        );
        return;
      }
      if (homeScenario === 'archive-unavailable') {
        response.end(JSON.stringify({ errors: [{ message: 'Fixture archive unavailable' }] }));
        return;
      }
      const offset = variables.after ? 16 : 0;
      const products = Array.from({ length: offset ? 2 : 16 }, (_, index) => {
        const number = String(offset + index + 1).padStart(2, '0');
        return {
          __typename: 'Product',
          id: `archive-${number}`,
          slug: `archive-${number}`,
          name: `Archive service ${number}`,
          logoUrl: null,
          summary: '',
          tags: [],
          publishedAt: number === '18' ? '2026-11-30T14:59:59.999Z' : '2026-11-30T15:00:00.000Z',
        };
      });
      response.end(
        JSON.stringify({
          data: {
            recentProductsPage: {
              __typename: 'RecentProductPage',
              products,
              nextCursor: offset ? null : 'archive-page-two',
            },
          },
        })
      );
      return;
    }
    if (operationName === 'HomeDiscoveryDestinations') {
      const links = (role: string) => (homeScenario === 'actions-empty' ? [] : [{ id: `${role}-home` }]);
      response.end(
        JSON.stringify({
          data: {
            publicFeatureCriteria: homeScenario === 'features-empty' ? [] : [{ id: 'history' }],
            documentation: { links: links('documentation') },
            download: { links: links('download') },
            roadmapExamples: visibleWorkExamples('ROADMAP').map(({ id }) => ({ id })),
            guideExamples: visibleWorkExamples('CONTRIBUTION_GUIDE').map(({ id }) => ({ id })),
          },
        })
      );
      return;
    }
    if (operationName === 'FreeExportOnDiscovery') {
      response.end(JSON.stringify({ data: { productsWithFreeExport: { products: [], nextAfter: null } } }));
      return;
    }
    if (operationName === 'PublishedMagazinesForMagazineIndex') {
      response.end(
        JSON.stringify({
          data: { publishedMagazines: { edges: [], pageInfo: { hasNextPage: false, endCursor: null } } },
        })
      );
      return;
    }
    if (operationName === 'ProductActionLinksOnDiscovery') {
      if (homeScenario === 'actions-unavailable') {
        response.end(JSON.stringify({ errors: [{ message: 'Fixture action links unavailable' }] }));
        return;
      }
      const productName = variables.locale === 'en' ? 'Draft Studio' : '드래프트 스튜디오';
      const link = (id: string, title: string, url: string) => ({ id, productName, title, url });
      const page =
        homeScenario === 'actions-empty'
          ? { links: [], nextAfter: null }
          : variables.role === 'download'
            ? { links: [link('files-a', 'Desktop', 'https://files.example/desktop')], nextAfter: null }
            : variables.after === 'docs-b'
              ? { links: [link('docs-c', 'CLI', 'https://docs.example/cli')], nextAfter: null }
              : {
                  links: [
                    link('docs-a', 'Guide', 'https://docs.example/start?version=3#intro'),
                    link('docs-http', 'Guide', 'http://docs.example/start?version=3#intro'),
                    link('docs-b', 'Guide', 'https://docs.example/reference'),
                  ],
                  nextAfter: 'docs-b',
                };
      response.end(JSON.stringify({ data: { productActionLinks: page } }));
      return;
    }
    if (operationName === 'FeatureCriteriaOnDiscovery') {
      if (homeScenario === 'features-unavailable') {
        response.end(JSON.stringify({ errors: [{ message: 'Fixture criteria unavailable' }] }));
        return;
      }
      const label = (criterionId: string, locale: string) => {
        const slug = criterionId === 'review' ? 'linked-workspace' : 'linked-editor';
        return linkedCompareProduct(slug, locale).featureComparison?.find(row => row.criterionId === criterionId);
      };
      const publicFeatureCriteria =
        homeScenario === 'features-empty'
          ? []
          : ['history', 'export', 'review'].map(id => ({
              id,
              __typename: 'PublicFeatureCriterion',
              labelKo: label(id, 'ko')?.label,
              labelEn: label(id, 'en')?.label,
              definitionKo: label(id, 'ko')?.definition,
              definitionEn: label(id, 'en')?.definition,
            }));
      response.end(JSON.stringify({ data: { publicFeatureCriteria } }));
      return;
    }
    if (operationName === 'ProductsByFeatureOnDiscovery') {
      const { criterionId, locale, after } = variables;
      const editor = discoveryProduct('linked-editor', locale, criterionId);
      const workspace = discoveryProduct('linked-workspace', locale, criterionId);
      const products =
        criterionId === 'history'
          ? after
            ? after === 'history-editor-23' && homeScenario !== 'features-ended'
              ? [workspace]
              : []
            : [
                editor,
                ...Array.from({ length: 23 }, (_, index) => ({
                  ...editor,
                  id: `history-editor-${index + 1}`,
                  slug: `history-editor-${index + 1}`,
                  name: `History Editor ${index + 1}`,
                })),
              ]
          : [editor, workspace].filter(product => product.features.length > 0);
      const nextAfter = criterionId === 'history' && !after ? (products.at(-1)?.id ?? null) : null;
      response.end(
        JSON.stringify({
          data: { productsByFeatureCriterion: { __typename: 'FeatureCriterionProductPage', products, nextAfter } },
        })
      );
      return;
    }
    if (operationName === 'ProductsCountOnHomePage') {
      if (homeScenario === 'count-delayed-error') {
        heldProductCounts.add(response);
        response.once('close', () => heldProductCounts.delete(response));
      } else if (homeScenario === 'count-error') {
        response.end(countErrorResponse);
      } else {
        response.end(JSON.stringify({ data: { productsCount: homeScenario === 'count-zero' ? 0 : 42 } }));
      }
      return;
    }
    if (homeScenario === 'discovery-legacy') {
      let missingField: string | undefined;
      if (operationName === 'PublicProductCategoriesOnDirectory') missingField = 'publicProductCategories';
      if (operationName === 'PublicProductTagOnTagPage') missingField = 'publicProductTag';
      if (missingField) {
        response.writeHead(400).end(
          JSON.stringify({
            errors: [
              {
                message: `Cannot query field "${missingField}" on type "Query".`,
                extensions: { code: 'GRAPHQL_VALIDATION_FAILED' },
              },
            ],
          })
        );
        return;
      }
    }
    if (operationName === 'PublicProductCategoriesOnDirectory') {
      response.end(JSON.stringify({ data: { publicProductCategories: directoryCategories } }));
      return;
    }
    if (operationName === 'PublicProductTagOnTagPage') {
      const id = variables?.id;
      const tag = id === canonicalFixtureTag.id || id === 'tag-alias-fixture' ? canonicalFixtureTag : null;
      response.end(JSON.stringify({ data: { publicProductTag: tag } }));
      return;
    }
    if (operationName === 'ProductsByTagOnSection') {
      const after = variables?.after;
      if (variables?.tagId !== canonicalFixtureTag.id || (after != null && after !== 'tag-next')) {
        response.end(JSON.stringify({ errors: [{ message: 'Unexpected tag ID or pagination cursor' }] }));
        return;
      }
      const node = after ? homeRecentProduct : nativeTouchProduct;
      response.end(
        JSON.stringify({
          data: {
            productsByTag: {
              totalCount: 2,
              edges: [{ node }],
              pageInfo: { hasNextPage: !after, endCursor: after ? 'tag-last' : 'tag-next' },
            },
          },
        })
      );
      return;
    }
    if (operationName === 'CategoriesOnCategoryNavigationSection') {
      response.end(
        JSON.stringify(
          homeScenario === 'category-error'
            ? { data: null, errors: [{ message: 'Fixture categories unavailable' }] }
            : { data: { categories: [homeCategory, designCategory] } }
        )
      );
      return;
    }
    const failPhoto = variables?.slug === 'unavailable-photos' && operationName === 'GetPhotosOnProductPhotos';
    const readsCompany = typeof query === 'string' && /\bownedCompany\s*\{/.test(query);
    const companyUnavailable = variables?.slug === 'unavailable-company' && readsCompany;
    if (failPhoto || companyUnavailable) {
      response.end(
        JSON.stringify({
          data: { productBySlug: failPhoto ? null : nativeTouchProduct },
          errors: [
            {
              message: 'Fixture section unavailable',
              path: failPhoto ? ['productBySlug'] : ['productBySlug', 'ownedCompany'],
            },
          ],
        })
      );
      return;
    }
    const companyDelayed = variables?.slug === 'delayed-company' && readsCompany;
    if (companyDelayed) await companyRead.promise;
    if (variables?.slug === 'linked-editor') {
      const project = (slug: string, reason: string | null, difference: string | null) => ({
        __typename: 'ProductAlternative',
        product: linkedCompareProduct(slug, variables.locale),
        reason,
        difference,
      });
      response.end(
        JSON.stringify({
          data: {
            productBySlug: {
              ...linkedCompareProduct(variables.slug, variables.locale),
              alternativeDetails: [
                project(
                  'linked-workspace',
                  variables.locale === 'ko' ? '편집자 추천' : 'Editor pick',
                  variables.locale === 'ko' ? '매일 스냅샷을 저장합니다' : 'Keeps daily snapshots'
                ),
                project('recent-fixture', null, null),
                project('compare-fixture', 'Different approach', null),
              ],
            },
          },
        })
      );
      return;
    }
    if (variables?.slug === 'github' || variables?.slug === 'trello') {
      const slug = variables.slug;
      const hidden =
        homeScenario === 'work-examples-tools-hidden' ||
        (homeScenario === 'work-examples-trello-hidden' && slug === 'trello');
      const product = { ...nativeTouchProduct, id: slug, slug, name: slug === 'github' ? 'GitHub' : 'Trello' };
      response.end(JSON.stringify({ data: { productBySlug: hidden ? null : product } }));
      return;
    }
    const selectedProduct = getFixtureProduct(variables?.slug);
    const product =
      selectedProduct.slug === alternativeFixture.slug
        ? {
            ...selectedProduct,
            alternativeDetails: [
              {
                __typename: 'ProductAlternative',
                product: homeRecentProduct,
                reason: variables.locale === 'en' ? null : '초대 없이 <example> 공동 편집',
                difference: variables.locale === 'en' ? 'Only local files are supported' : '로컬 파일만 지원',
              },
              { __typename: 'ProductAlternative', product: compareProduct, reason: null, difference: null },
            ],
          }
        : selectedProduct;
    const searchResults =
      variables?.query === 'company-retry-fixture'
        ? [getFixtureProduct('company-retry')]
        : variables?.query === 'section-retry-fixture'
          ? [nativeTouchProduct]
          : [];
    response.end(
      JSON.stringify({
        data: {
          productBySlug:
            variables?.slug === 'missing-fixture-product' ||
            (variables?.slug === 'figma-e2e' &&
              (homeScenario === 'goals-service-hidden' ||
                homeScenario === 'goals-magazine-deleted' ||
                homeScenario === 'goals-empty'))
              ? null
              : companyDelayed
                ? { ...product, ownedCompany: delayedCompany }
                : product,
          searchProducts: searchResults,
          productsByOfficialUrl: {
            matches: [{ slug: 'figma-e2e', name: 'Orbit official', exact: true }],
            canSuggest: false,
          },
          searchMagazineTitles: [],
          visualFlows: { edges: [] },
          productSearchResults:
            variables?.query === 'search-match-fixture'
              ? [
                  {
                    product: nativeTouchProduct,
                    coverScreenshot: {
                      id: 'search-editor-cover',
                      imageUrl: '/images/main-hero-banner.png',
                      imageAlt: 'Service editor workspace',
                    },
                    match: { field: 'DESCRIPTION', excerpt: 'Draft and share workspaces.' },
                  },
                  {
                    product: compareProduct,
                    coverScreenshot: null,
                    match: { field: 'CATEGORY', excerpt: 'Productivity' },
                  },
                  {
                    product: homeRecentProduct,
                    coverScreenshot: null,
                    match: null,
                  },
                ]
              : searchResults.map(product => ({
                  product,
                  coverScreenshot: null,
                  match: null,
                })),
          categories: [],
          publicProductCategories: [],
          categoryBySlug:
            [...discoveryCategories, ...directoryCategories].find(category => category.slug === variables?.slug) ??
            null,
          productsByCategory:
            variables?.slug === 'empty-tools'
              ? { ...homeCategoryProducts, totalCount: 0, edges: [] }
              : variables?.slug === 'directory-10'
                ? directoryProducts
                : homeCategoryProducts,
          rankedProducts: [
            'TrendingProductsOnTrendingProductSection',
            'CompactTrendingPreviewForSearchProductList',
          ].includes(operationName)
            ? [nativeTouchProduct]
            : [],
          recentProducts: [homeRecentProduct],
        },
      })
    );
  });
}).listen(16470, '127.0.0.1');

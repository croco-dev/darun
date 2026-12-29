import {
  PRODUCT_RESEARCH_DRAFT_VERSION,
  hashSourceSnapshot,
  normalizeResearchSources,
  type NormalizedResearchSource,
  type ProductResearchDraftV1,
} from '@darun/products-domain';
import { LlmCompletionError, RetryableError } from '@darun/utils-llm';
import { describe, expect, it, vi } from 'vitest';
import { quotesHaveDistinctConditions, quotesHaveSharedConditions } from '../productResearchQuotedConditions';
import { ProductResearchReviewService } from '../ProductResearchReviewService';
import { ProductResearchService, type ProductResearchWebSearch } from '../ProductResearchService';

function source(overrides: Partial<NormalizedResearchSource> = {}): NormalizedResearchSource {
  return {
    id: 's1',
    title: 'Linear 공식',
    url: 'https://linear.app/',
    hostname: 'linear.app',
    snippet: 'Linear는 이슈 트래킹 도구입니다',
    extraSnippets: ['빠르게 이슈를 관리합니다'],
    relationToInput: 'INPUT_HOST_MATCH',
    ...overrides,
  };
}

function llmPayload(featureSourceId = 's1') {
  return {
    name: 'Linear',
    nameAnchors: [{ sourceId: 's1', excerpt: 'Linear는 이슈' }],
    summary: '이슈 트래킹 도구',
    summaryAnchors: [{ sourceId: 's1', excerpt: '이슈 트래킹 도구입니다' }],
    categoryCandidates: [],
    features: [
      {
        name: '이슈 관리',
        summary: '이슈를 빠르게 관리',
        emoji: '✨',
        anchors: [{ sourceId: featureSourceId, excerpt: '빠르게 이슈를 관리합니다' }],
        scopeAnchors: [],
        sourceComparisons: [],
      },
    ],
    tags: ['협업'],
    companyCandidate: null,
    alternativeCandidates: [],
    suggestedSlug: 'linear',
    warnings: [],
  };
}

describe('quoted comparison conditions', () => {
  it.each([
    ['CSV export helps teams plan reporting.', 'CSV export lets managers plan reporting.', false],
    ['CSV export is free on the Business Plus plan.', 'CSV export costs extra on the Enterprise Plus plan.', true],
    ['CSV export is free on Personal plans.', 'CSV export costs extra on Business plans.', true],
    ['personal 플랜에서 CSV 내보내기는 무료입니다.', 'business 플랜에서 CSV 내보내기는 유료입니다.', true],
    ['CSV export is free on the Business or Enterprise plan.', 'CSV export costs extra on the Business plan.', false],
    ['Business/Enterprise 플랜에서 CSV 내보내기는 무료입니다.', 'Business 플랜에서 CSV 내보내기는 유료입니다.', false],
    [
      'Personal 또는 Business 플랜에서 CSV 내보내기는 무료입니다.',
      'Personal 플랜에서 CSV 내보내기는 유료입니다.',
      false,
    ],
    ['CSV export is free only on the Business plan.', 'CSV export is free only on the Enterprise plan.', false],
    ['CSV export is free only on the Business plan.', 'CSV export is paid on the Personal plan.', false],
    [
      'CSV export is free on the Business plan or the Personal plan.',
      'CSV export costs extra on the Personal plan.',
      false,
    ],
    [
      'CSV export is free on the Business plan.',
      'CSV export costs extra on the Business plan to subsidize free export on the Personal plan.',
      false,
    ],
    ['CSV export is free in the EU region.', 'CSV export costs extra in the European Union region.', false],
    ['CSV export is free in the US region.', 'CSV export costs extra in the North America region.', false],
    ['CSV export is free in the US or in Canada.', 'CSV export costs extra in the US.', false],
    ['In North America, CSV export is free.', 'In South America, CSV export costs extra.', true],
    ['As of 2026, CSV export is free.', 'Effective 2026-01-01, CSV export costs extra.', false],
    ['During 2025, CSV export is free.', 'During 2026, CSV export costs extra.', true],
    ['Effective 2025 through 2027, CSV export is free.', 'Effective 2026, CSV export costs extra.', false],
    ['Effective 2025, CSV export is free.', 'Effective 2026, CSV export costs extra.', false],
    ['CSV 내보내기는 EU 지역에서 무료입니다.', 'CSV 내보내기는 독일에서 유료입니다.', false],
    ['CSV export is free on the desktop app.', 'CSV export costs extra on the mobile app.', true],
  ])('compares literal scope in %s and %s', (first, second, distinct) => {
    expect(quotesHaveDistinctConditions(first, second)).toBe(distinct);
  });

  it.each([
    ['in the Northern market', 'in the Southern market'],
    ['on selected plans', 'on some plans'],
    ['on macOS', 'on Windows'],
    ['before March 2026', 'after March 2026'],
    ['for administrators', 'for guests'],
    ['북부에서', '남부에서'],
  ])('leaves unverified scope %s and %s for review', (first, second) => {
    const free = `CSV export is free ${first}.`;
    const paid = `CSV export costs extra ${second}.`;
    expect(quotesHaveSharedConditions(free, paid)).toBe(false);
    expect(quotesHaveDistinctConditions(free, paid)).toBe(false);
  });
});

describe('ProductResearchService.buildDraftValidator', { timeout: 15_000 }, () => {
  const csvExport = 'CSV export';
  const csvExportKo = 'CSV 내보내기';
  const businessWithoutFee = 'Linear includes CSV export at no charge on the Business plan.';
  const businessWithoutFeeKo = 'Linear는 Business 플랜에서 CSV 내보내기를 무료로 제공합니다.';

  type ComparisonFixture = readonly [feature: string, first: string, second: string];
  const comparisonsByKind: Record<'CONFLICT' | 'DIFFERENT_CONDITIONS', Record<string, ComparisonFixture>> = {
    CONFLICT: {
      possessivePlanName: [csvExport, businessWithoutFee, 'Linear charges extra for CSV export on its Business plan.'],
      negatedFreeFeature: [
        csvExport,
        businessWithoutFee,
        'Linear does not include CSV export for free on the Business plan; a paid subscription is required.',
      ],
      noFreeOffer: [
        csvExport,
        'Linear offers free CSV export on the Business plan.',
        'Linear offers no free CSV export on the Business plan.',
      ],
      paidFeatureOffer: [
        csvExport,
        'Linear offers CSV export on the Business plan for free.',
        'Linear offers paid CSV export on the Business plan.',
      ],
      koreanAdditionalFee: [
        csvExportKo,
        businessWithoutFeeKo,
        'Linear에서는 Business 플랜에서 CSV 내보내기에 별도 비용을 부과합니다.',
      ],
      koreanFreeDenial: [
        csvExportKo,
        businessWithoutFeeKo,
        'Linear에서는 Business 플랜에서 CSV 내보내기가 무료가 아닙니다.',
      ],
    },
    DIFFERENT_CONDITIONS: {
      paidSubscription: [
        csvExport,
        'Linear includes CSV export at no charge on the Personal plan.',
        'Linear requires a paid subscription for CSV export on the Business plan.',
      ],
      multiWordPlanNames: [
        csvExport,
        'On the Personal Plus plan, Linear offers free CSV export.',
        'On the Business Plus plan, Linear charges an additional fee for CSV export.',
      ],
      regionBeforeClaim: [
        csvExport,
        'In the EU, Linear offers free CSV export.',
        'In the US, Linear charges for CSV export on the Business plan.',
      ],
      regionalUserCohorts: [
        csvExport,
        'Linear offers EU users free CSV export on the Business plan.',
        'Linear offers US users paid CSV export on the Business plan.',
      ],
      koreanRegionParticles: [
        csvExportKo,
        'Linear는 일본에서 CSV 내보내기를 무료로 제공합니다.',
        'Linear는 미국에서 CSV 내보내기에 별도 비용을 부과합니다.',
      ],
      koreanEuropeanRegions: [
        csvExportKo,
        'Linear는 독일에서 CSV 내보내기를 무료로 제공합니다.',
        'Linear는 프랑스에서 CSV 내보내기에 별도 비용을 부과합니다.',
      ],
      differentYears: [
        csvExport,
        'During 2025, Linear offers free CSV export.',
        'During 2026, Linear charges for CSV export on the Business plan.',
      ],
      chatFeatureNoun: [
        '채팅',
        'Linear는 Personal 플랜에서 채팅 기능을 무료로 제공합니다.',
        'Linear는 Business 플랜에서 채팅 기능에 별도의 비용을 부과합니다.',
      ],
      templateSeparatePayment: [
        '템플릿',
        'Linear는 Personal 플랜에서 템플릿을 무료로 제공합니다.',
        'Linear는 Business 플랜에서 템플릿에 별도의 결제가 필요합니다.',
      ],
      localizedPlanNames: [
        csvExportKo,
        'Linear는 개인용 요금제에서 CSV 내보내기를 무료로 제공합니다.',
        'Linear는 기업용 요금제에서 CSV 내보내기에 별도 비용을 부과합니다.',
      ],
    },
  };
  const comparisonCases = Object.entries(comparisonsByKind).flatMap(([kind, fixtures]) =>
    Object.entries(fixtures).map(([name, [featureName, firstExcerpt, secondExcerpt]]) => ({
      name,
      kind,
      featureName,
      firstExcerpt,
      secondExcerpt,
    }))
  );

  it.each(comparisonCases)('비교 발췌를 출처와 함께 보존한다 ($kind, $name)', fixture => {
    const { kind, featureName, firstExcerpt, secondExcerpt } = fixture;
    const unrelatedExcerpt = 'Linear imports from Calendar, and Calendar charges extra for CSV export on Business.';
    const otherProductExcerpt = 'Calendar does not offer free CSV export.';
    const otherFeatureExcerpt = 'Linear charges for PDF export plus CSV import on the Business plan.';
    const conditionFirstExcerpt = 'On the Business plan, Linear does not offer free CSV export.';
    const first = { sourceId: 's1', excerpt: firstExcerpt, productNames: ['Linear'] };
    const second = { sourceId: 'pricing', excerpt: secondExcerpt, productNames: ['Linear'] };
    const raw = llmPayload();
    const build = (
      anchors: (typeof first)[],
      extra?: {
        first?: string;
        second?: string;
        secondTitle?: string;
        secondSnippet?: string;
        secondUrl?: string;
        originalUrl?: string;
        draftName?: string;
        comparisons?: { kind: string; anchors: (typeof first)[]; featurePhrase?: string }[];
      }
    ) =>
      ProductResearchService.buildDraftValidator({
        raw: {
          ...raw,
          features: [
            {
              ...raw.features[0],
              name: extra?.draftName ?? featureName,
              summary: 'Export data as CSV.',
              anchors: [first],
              sourceComparisons: extra?.comparisons ?? [{ kind, anchors }],
            },
            raw.features[0],
          ],
        },
        originalUrl: extra?.originalUrl ?? 'https://linear.app/',
        sources: [
          source({
            extraSnippets: [firstExcerpt, '빠르게 이슈를 관리합니다', ...(extra?.first ? [extra.first] : [])],
          }),
          source({
            id: 'pricing',
            url: extra?.secondUrl ?? 'https://linear.app/pricing',
            title: extra?.secondTitle ?? 'Linear 공식',
            snippet: extra?.secondSnippet ?? secondExcerpt,
            extraSnippets: extra?.second ? [extra.second] : [],
          }),
        ],
        categories: [],
        model: 'test',
        promptVersion: 'research-v5',
      });
    const draft = build([first, second]);
    expect(draft.features[0]).toMatchObject({
      sourceComparisons: [
        {
          kind,
          anchors: [
            { sourceId: 's1', excerpt: firstExcerpt },
            { sourceId: 'pricing', excerpt: secondExcerpt },
          ],
        },
      ],
    });
    expect(draft.features[1]?.sourceComparisons).toEqual([]);
    expect(build([first, first]).features[0]?.sourceComparisons).toEqual([]);
    expect(
      build([first, second], {
        comparisons: [
          { kind, anchors: [first, second] },
          { kind, anchors: [second, first] },
        ],
      }).features[0]?.sourceComparisons
    ).toEqual(draft.features[0]?.sourceComparisons);
    const swappedKind = kind === 'CONFLICT' ? 'DIFFERENT_CONDITIONS' : 'CONFLICT';
    expect(
      build([first, second], { comparisons: [{ kind: swappedKind, anchors: [first, second] }] }).features[0]
        ?.sourceComparisons
    ).toMatchObject([{ kind: kind === 'CONFLICT' ? 'NEEDS_REVIEW' : 'DIFFERENT_CONDITIONS' }]);
    expect(
      build([first, { ...second, excerpt: otherProductExcerpt, productNames: ['Calendar'] }], {
        second: otherProductExcerpt,
      }).features[0]?.sourceComparisons
    ).toEqual([]);
    const contrastExcerpt = 'Linear does not include PDF export, but CSV export remains free on the Business plan.';
    const unrelatedDenial = 'Linear does not support PDF export; Calendar offers free CSV export on the Business plan.';
    const indirectProduct = 'Linear customers use Calendar for free CSV export on the Business plan.';
    for (const excerpt of [unrelatedExcerpt, otherFeatureExcerpt, contrastExcerpt, unrelatedDenial, indirectProduct]) {
      expect(build([first, { ...second, excerpt }], { second: excerpt }).features[0]?.sourceComparisons).toMatchObject([
        { kind: 'NEEDS_REVIEW', anchors: [{ excerpt: firstExcerpt }, { excerpt }] },
      ]);
    }
    const competingClaim = `Linear does not support ${featureName}, but Calendar does.`;
    expect(
      build([first, { ...second, excerpt: competingClaim, productNames: ['Linear', 'Calendar'] }], {
        second: competingClaim,
      }).features[0]?.sourceComparisons
    ).toMatchObject([{ kind: 'NEEDS_REVIEW', anchors: [{ excerpt: firstExcerpt }, { excerpt: competingClaim }] }]);
    const laterClaim = `Calendar includes ${featureName}, but Linear does not support ${featureName}.`;
    expect(
      build([first, { ...second, excerpt: laterClaim, productNames: ['Calendar', 'Linear'] }], {
        second: laterClaim,
      }).features[0]?.sourceComparisons
    ).toMatchObject([{ kind: 'NEEDS_REVIEW', anchors: [{ excerpt: firstExcerpt }, { excerpt: laterClaim }] }]);
    expect(
      build([first, { ...second, excerpt: laterClaim, productNames: ['Calendar', 'Linear'] }], {
        second: laterClaim,
        secondUrl: 'https://linear.app/products/compare',
      }).features[0]?.sourceComparisons
    ).toMatchObject([{ kind: 'NEEDS_REVIEW', anchors: [{ excerpt: firstExcerpt }, { excerpt: laterClaim }] }]);
    expect(
      build([first, second], { secondUrl: 'https://linear.app/products/compare' }).features[0]?.sourceComparisons
    ).toMatchObject([{ kind: 'NEEDS_REVIEW' }]);
    const unnamedExcerpt = 'CSV export requires an extra fee on the Business plan.';
    const unnamedQuote = { ...second, excerpt: unnamedExcerpt, productNames: [] };
    expect(build([first, unnamedQuote], { second: unnamedExcerpt }).features[0]?.sourceComparisons).toMatchObject([
      { kind: 'NEEDS_REVIEW', anchors: [{ excerpt: firstExcerpt }, { excerpt: unnamedExcerpt }] },
    ]);
    expect(
      build([first, unnamedQuote], {
        second: unnamedExcerpt,
        secondUrl: 'https://docs.linear.app/pricing',
        originalUrl: 'https://www.linear.app/',
      }).features[0]?.sourceComparisons
    ).toMatchObject([{ kind: 'NEEDS_REVIEW' }]);
    expect(
      build([first, unnamedQuote], {
        second: unnamedExcerpt,
        secondUrl: 'https://linear.app/products/calendar',
      }).features[0]?.sourceComparisons
    ).toEqual([]);
    const sharedExcerpt = `Linear and Calendar both offer free ${featureName} on the Business plan.`;
    const sharedQuote = { ...first, excerpt: sharedExcerpt, productNames: ['Linear', 'Calendar'] };
    const conditionFirst = { ...second, excerpt: conditionFirstExcerpt };
    expect(
      build(
        [
          { ...conditionFirst, sourceId: first.sourceId },
          { ...sharedQuote, sourceId: second.sourceId },
        ],
        {
          first: conditionFirstExcerpt,
          second: sharedExcerpt,
          secondUrl: 'https://linear.app/products/compare',
        }
      ).features[0]?.sourceComparisons
    ).toMatchObject([
      { kind: 'NEEDS_REVIEW', anchors: [{ excerpt: conditionFirstExcerpt }, { excerpt: sharedExcerpt }] },
    ]);
    expect(
      build([sharedQuote, conditionFirst], {
        first: sharedExcerpt,
        second: conditionFirstExcerpt,
        comparisons: [{ kind: 'CONFLICT', anchors: [sharedQuote, conditionFirst] }],
      }).features[0]?.sourceComparisons
    ).toMatchObject([
      {
        kind: featureName === 'CSV export' ? 'CONFLICT' : 'NEEDS_REVIEW',
        anchors: [{ excerpt: sharedExcerpt }, { excerpt: conditionFirstExcerpt }],
      },
    ]);
    const sharedDenial = `Linear and Calendar do not offer free ${featureName} on the Business plan.`;
    expect(
      build([sharedQuote, { ...sharedQuote, sourceId: second.sourceId, excerpt: sharedDenial }], {
        first: sharedExcerpt,
        second: sharedDenial,
        comparisons: [
          {
            kind: 'CONFLICT',
            anchors: [sharedQuote, { ...sharedQuote, sourceId: second.sourceId, excerpt: sharedDenial }],
          },
        ],
      }).features[0]?.sourceComparisons
    ).toMatchObject([{ kind: 'CONFLICT' }]);
    const misleadingWords = `Linear offers free ${featureName} on the Business plan`;
    const misleadingQuote = `${misleadingWords}.`;
    const wholeStatement = `The claim that ${misleadingWords} is false.`;
    expect(
      build([first, { ...second, excerpt: misleadingQuote }], {
        secondTitle: misleadingQuote,
        secondSnippet: wholeStatement,
      }).features[0]?.sourceComparisons
    ).toMatchObject([{ kind: 'NEEDS_REVIEW', anchors: [{ excerpt: firstExcerpt }, { excerpt: wholeStatement }] }]);
    const unrelatedPricing = `Linear does not offer free ${featureName}; see pricing for the Enterprise plan.`;
    const crossReference = { ...second, excerpt: unrelatedPricing };
    expect(
      build([first, crossReference], {
        second: unrelatedPricing,
        comparisons: [{ kind: 'DIFFERENT_CONDITIONS', anchors: [first, crossReference] }],
      }).features[0]?.sourceComparisons
    ).toMatchObject([{ kind: 'NEEDS_REVIEW' }]);
    if (featureName === 'CSV 내보내기') {
      const free = { ...first, excerpt: 'Linear는 Business 플랜에서 CSV 내보내기를 무료로 제공합니다.' };
      const notPaid = { ...second, excerpt: 'Linear에서는 Business 플랜에서 CSV 내보내기가 유료가 아닙니다.' };
      expect(
        build([free, notPaid], {
          first: free.excerpt,
          second: notPaid.excerpt,
          comparisons: [{ kind: 'CONFLICT', anchors: [free, notPaid] }],
        }).features[0]?.sourceComparisons
      ).toMatchObject([{ kind: 'NEEDS_REVIEW' }]);
    }
    if (featureName === 'CSV export') {
      const australia = { ...first, excerpt: 'Linear offers free CSV export in Australia.' };
      const newZealand = { ...second, excerpt: 'Linear charges extra for CSV export in New Zealand.' };
      const regional = [australia, newZealand];
      expect(
        build(regional, {
          first: australia.excerpt,
          second: newZealand.excerpt,
          comparisons: [{ kind: 'CONFLICT', anchors: regional }],
        }).features[0]?.sourceComparisons
      ).toMatchObject([
        { kind: 'DIFFERENT_CONDITIONS', anchors: [{ excerpt: australia.excerpt }, { excerpt: newZealand.excerpt }] },
      ]);
      for (const [firstQuote, secondQuote] of [
        [
          'Linear includes CSV export at no charge on the Business plan.',
          'Linear requires a paid subscription for CSV export on the Business plan.',
        ],
        [
          'Linear provides CSV export with free training on the Personal plan.',
          'Linear charges extra for CSV export on the Business plan.',
        ],
        [
          'Linear supports CSV export on the Business plan.',
          'Linear does not support CSV export templates on the Business plan.',
        ],
        [
          'Linear offers free CSV export for personal use on the Business plan.',
          'Linear charges extra for CSV export for commercial use on the Business plan.',
        ],
        [
          'Linear allows Calendar to offer free CSV export on the Business plan.',
          'Linear charges extra for CSV export on the Business plan.',
        ],
        [
          'Linear offers free CSV export on the Business plan.',
          'Linear never charges for CSV export on the Business plan.',
        ],
        [
          'Linear offers free CSV export on the Business plan.',
          'Linear does not offer paid CSV export on the Business plan.',
        ],
        [
          'Linear offers no free CSV export on the Business plan.',
          'Linear charges extra for CSV export on the Business plan.',
        ],
      ]) {
        const anchors = [
          { ...first, excerpt: firstQuote },
          { ...second, excerpt: secondQuote },
        ];
        expect(
          build(anchors, {
            first: firstQuote,
            second: secondQuote,
            comparisons: [{ kind: 'CONFLICT', anchors }],
          }).features[0]?.sourceComparisons
        ).toMatchObject([{ kind: 'NEEDS_REVIEW', anchors: [{ excerpt: firstQuote }, { excerpt: secondQuote }] }]);
      }
      const pdf = { ...first, excerpt: 'Linear supports PDF export on the Business plan.' };
      const csv = { ...second, excerpt: 'Linear does not support CSV export on the Business plan.' };
      expect(
        build([pdf, csv], {
          draftName: 'Export',
          first: pdf.excerpt,
          second: csv.excerpt,
          comparisons: [{ kind: 'CONFLICT', anchors: [pdf, csv] }],
        }).features[0]?.sourceComparisons
      ).toMatchObject([{ kind: 'NEEDS_REVIEW' }]);
      expect(
        build([{ ...first, excerpt: sharedExcerpt, productNames: ['Calendar'] }, conditionFirst], {
          first: sharedExcerpt,
          second: conditionFirstExcerpt,
        }).features[0]?.sourceComparisons
      ).toMatchObject([
        { kind: 'NEEDS_REVIEW', anchors: [{ excerpt: sharedExcerpt }, { excerpt: conditionFirstExcerpt }] },
      ]);
      expect(
        build([first, second], {
          draftName: 'CSV 내보내기',
          comparisons: [{ kind, anchors: [first, second], featurePhrase: 'CSV export' }],
        }).features[0]?.sourceComparisons
      ).toEqual(draft.features[0]?.sourceComparisons);
      const audienceFirst = { ...first, excerpt: 'Linear includes free CSV export for enterprise customers.' };
      const audienceSecond = { ...second, excerpt: 'Linear charges extra for PDF export for enterprise customers.' };
      expect(
        build([audienceFirst, audienceSecond], {
          first: audienceFirst.excerpt,
          second: audienceSecond.excerpt,
          draftName: 'CSV 내보내기',
          comparisons: [
            { kind: 'CONFLICT', anchors: [audienceFirst, audienceSecond], featurePhrase: 'enterprise customers' },
          ],
        }).features[0]?.sourceComparisons
      ).toMatchObject([{ kind: 'NEEDS_REVIEW' }]);
      const directFree = 'Linear offers free CSV export on the Business plan.';
      for (const equivalentFree of [
        'Linear offers CSV export free of charge to paid customers on the Business plan.',
        'Linear does not charge extra for CSV export on the Business plan.',
        'Linear does not charge for CSV export on the Business plan.',
        'Linear does not require a paid subscription for CSV export on the Business plan.',
        'Linear offers free CSV export on the Business plan for users who cannot access its API.',
        'Linear supports CSV export with free text fields on the Business plan.',
      ]) {
        const samePlanQuotes = [
          { ...first, excerpt: directFree },
          { ...second, excerpt: equivalentFree },
        ];
        expect(
          build(samePlanQuotes, {
            first: directFree,
            second: equivalentFree,
            comparisons: [{ kind: 'CONFLICT', anchors: samePlanQuotes }],
          }).features[0]?.sourceComparisons
        ).toMatchObject([{ kind: 'NEEDS_REVIEW' }]);
      }
    }
    const paraphrasedFree = 'Linear can export comma-separated values free of charge on the Business plan.';
    const pdfFee = 'Linear charges extra to export PDF files on the Business plan.';
    expect(
      build(
        [
          { ...first, excerpt: paraphrasedFree },
          { ...second, excerpt: pdfFee },
        ],
        {
          first: paraphrasedFree,
          second: pdfFee,
        }
      ).features[0]?.sourceComparisons
    ).toMatchObject([{ kind: 'NEEDS_REVIEW', anchors: [{ excerpt: paraphrasedFree }, { excerpt: pdfFee }] }]);
    expect(() => build([first, { ...second, excerpt: 'Linear offers unlimited CSV exporting.' }])).toThrow(
      /발췌가 출처에 존재하지 않습니다/
    );
  });

  describe('availability evidence', () => {
    const scheduled = 'Linear CSV export launches on March 1, 2020.';
    const announcement = 'Linear announces March 1, 2020 as the launch date for CSV export.';
    const upcoming = 'Linear CSV export is coming in March 2020.';
    const development = 'Linear CSV export is in development.';
    const planned = 'Linear CSV export is planned.';
    const koreanDevelopment = 'Linear는 CSV export를 개발 중입니다.';
    const rollout = 'Linear CSV export will roll out on March 1, 2020.';
    const koreanSchedule = 'Linear의 CSV export는 2020년 3월 1일에 출시됩니다.';
    const postAndTargetDate = 'On January 1, 2020, Linear announced the launch date for CSV export as March 1, 2020.';
    const mixedSubjects =
      'On April 2, 2020, Linear CSV export is in development, but PDF export is generally available.';
    const productPrefix = 'On April 2, 2020, Linear Calendar released CSV export to all customers.';
    const beta = 'On 2020-03-15, Linear CSV export entered private beta.';
    const audience = 'Only workspace admins in Canada can participate.';
    const restricted = 'Linear CSV export is now available only to invited workspace administrators.';
    const older = 'On 2019-05-20, Linear released CSV export to all customers.';
    const sibling = 'On 2020-04-02, Linear released PDF export to all customers.';
    const integration = 'On 2020-04-02, Calendar released CSV export for integration with Linear to all customers.';
    const release = 'On April 2, 2020, Linear released CSV export to all customers.';
    const undatedRelease = 'Linear has officially released CSV export.';
    const futureBeta = 'Linear will open a private beta for CSV export next month.';
    const conditional = 'Linear CSV export를 정식 출시하면 공지합니다.';
    const negated = 'It is not yet true that Linear CSV export is now generally available.';
    const draft = (
      quotes: {
        original: string;
        excerpt?: string;
        reportedProducts?: string[];
        otherProduct?: boolean;
        scope?: boolean;
        availabilityHold?: 'PLANNED' | 'LIMITED_BETA' | 'REVIEW_REQUIRED';
        sourceIndex?: number;
        proposalIndex?: number;
        proposalName?: string;
        external?: boolean;
        uncited?: boolean;
        extraSnippets?: string[];
        title?: string;
        summary?: string;
        sourceName?: string;
        url?: string;
      }[],
      separateProposals = false,
      featureName = 'CSV export',
      originalUrl = 'https://linear.app/',
      identityUrl = 'https://linear.app/'
    ) => {
      const payload = llmPayload();
      const sources = quotes.map(({ original, otherProduct, external, extraSnippets, title, url }, index) =>
        source({
          id: `claim-${index}`,
          url:
            url ??
            (otherProduct || external ? 'https://calendar.example/news' : `https://linear.app/changelog/${index}`),
          snippet: original,
          ...(title ? { title } : {}),
          ...(extraSnippets ? { extraSnippets } : {}),
          ...(otherProduct || external ? { hostname: 'calendar.example', relationToInput: 'EXTERNAL' as const } : {}),
        })
      );
      const anchors = quotes.map(
        ({ original, excerpt, otherProduct, reportedProducts, availabilityHold, sourceIndex }, index) => ({
          sourceId: `claim-${sourceIndex ?? index}`,
          excerpt: excerpt ?? original,
          productNames: reportedProducts ?? [otherProduct ? 'Calendar' : 'Linear'],
          ...(availabilityHold ? { availabilityHold } : {}),
        })
      );
      const feature = {
        ...payload.features[0],
        name: featureName,
        sourceName: quotes[0]?.sourceName,
        summary: quotes[0]?.summary ?? payload.features[0]!.summary,
      };
      return ProductResearchService.buildDraftValidator({
        raw: {
          ...payload,
          features: separateProposals
            ? [...new Set(quotes.map((quote, index) => quote.proposalIndex ?? index))].map(proposalIndex => {
                const belongs = (index: number) => (quotes[index]?.proposalIndex ?? index) === proposalIndex;
                const proposal = quotes.find((_, index) => belongs(index));
                const citations = anchors.filter((_, index) => belongs(index) && !quotes[index]?.scope);
                const scopeAnchors = anchors.filter((_, index) => belongs(index) && quotes[index]?.scope);
                return {
                  ...feature,
                  sourceName: proposal?.sourceName ?? feature.sourceName,
                  name: proposal?.proposalName ?? (proposalIndex === 0 ? 'CSV export' : 'CSV-Export'),
                  summary: proposal?.summary ?? citations[0]!.excerpt,
                  anchors: citations,
                  scopeAnchors,
                };
              })
            : [
                {
                  ...feature,
                  anchors: anchors.filter((_, index) => !quotes[index]?.scope && !quotes[index]?.uncited),
                  scopeAnchors: anchors.filter((_, index) => quotes[index]?.scope && !quotes[index]?.uncited),
                },
              ],
        },
        originalUrl,
        sources: [source({ url: identityUrl }), ...sources],
        categories: [],
        model: 'test',
        promptVersion: 'research-v6',
      });
    };
    const androidBeta = 'On March 1, 2020, Linear CSV export entered private beta for Android.';
    const iosLaunch = 'On April 2, 2020, Linear launched CSV export for iOS.';
    const canadaBeta = 'On March 1, 2020, Linear CSV export entered private beta for invited admins in Canada.';
    const canadaRelease = 'On April 2, 2020, Linear released CSV export to all users in Canada.';
    const usRelease = 'On April 2, 2020, Linear released CSV export with support for US workspaces.';
    const iosBeta = 'On March 1, 2020, Linear CSV export entered private beta for iOS.';
    const translated = 'CSV 내보내기';
    const limited = { original: `${beta} ${audience}`, excerpt: beta };
    const ordinaryAvailability = 'Linear CSV export is now available.';
    const separateBeta = 'Linear CSV export is in private beta for invited Canadian admins.';
    const releaseWithRestriction = 'On April 2, 2020, Linear CSV export is officially released.';

    it.each([
      'Canadian users',
      'Canadian subscribers',
      'free plan users',
      'Enterprise plan customers',
      'API developers',
    ])('keeps the feature on hold when %s remain in beta', audience => {
      const original = `${release.slice(0, -1)}, but ${audience} remain in private beta.`;
      const result = draft([{ original, excerpt: release.slice(0, -1) }]);
      expect(result.features).toEqual([]);
      expect(result.heldFeatures?.[0]?.availability).toMatchObject({
        stage: 'LIMITED_BETA',
        anchor: { excerpt: original },
      });
    });

    it.each([
      'Linear CSV export is projected to ship in March 2020.',
      'Linear expects CSV export to ship in Q2 2020.',
      'Linear CSV export launches on 1st March 2020.',
      'Linear intends to introduce CSV export in March 2020.',
      'Linear CSV export availability is targeted for March 1, 2020.',
      "Linear's planned launch of CSV export is March 1, 2020.",
      'Linear CSV export will let teams export issue rows next month.',
      'Linear CSV export is coming this fall.',
      'Linear hopes to introduce CSV export in March 2020.',
      'Linear CSV export is expected by June 30, 2025.',
      'Linear CSV export should be available by June 30, 2025.',
      'Linear CSV export should launch in May 2020.',
      'Linear CSV export will be ready to use in March 2020.',
      'Linear CSV export will be ready by March 10, 2020.',
      'Linear plans to bring CSV export to all customers in March 2020.',
      'Linear is to launch CSV export before the end of 2020.',
      'Linear plans on adding CSV export in March 2020.',
      'Linear was targeting a March 2020 launch for CSV export.',
      'Linear is aiming for a March 2020 launch of CSV export.',
      'Starting March 1, 2020, Linear customers will be able to use CSV export.',
      'Linear CSV export will let teams export issue rows on March 1, 2020.',
      'Linear CSV export will let teams export issue rows starting in early 2020.',
      'Linear is preparing to launch CSV export.',
      'Linear CSV export is due for release.',
      'Linear CSV export is pending release.',
      'Linear CSV export rollout will begin on March 1, 2020.',
      'Linear CSV export will let teams download issue rows.',
      'Linear plans for CSV export to be available in March 2020.',
      'Linear CSV export is not available yet.',
      'Linear is planning to launch CSV export.',
      'Linear CSV export is on track for a March 2020 launch.',
      'On January 2, 2020, Linear confirmed CSV export is generally available as of April 2, 2020.',
      'Linear CSV export will debut on March 1, 2020.',
      'Linear CSV export will be enabled on March 1, 2020.',
    ])('holds elapsed shipping forecasts even when the model omits the status (%s)', original => {
      const result = draft([{ original, summary: 'Export rows to CSV.' }]);
      expect(result.features).toEqual([]);
      expect(result.heldFeatures?.[0]?.availability).toMatchObject({
        stage: 'PLANNED',
        anchor: { excerpt: original },
      });
    });

    it.each([
      'Linear CSV export: Scheduled for March 1, 2020',
      'Upcoming feature: Linear CSV export',
      'Next up: Linear CSV export',
    ])('retains a scheduled release when only the official heading states the forecast (%s)', title => {
      const result = draft([{ original: 'Linear CSV export lets you export rows.', title }]);
      expect(result.features).toEqual([]);
      expect(result.heldFeatures?.[0]?.availability).toMatchObject({ stage: 'PLANNED', anchor: { excerpt: title } });
    });

    it('honors the date the forecast was announced while preserving early actual launches', () => {
      const olderRelease = 'On April 2, 2020, Linear officially released CSV export after the announcement.';
      const oldForecast = 'Linear announced on March 1, 2020 that CSV export would launch next quarter.';
      const newForecast = 'Linear announced on March 1, 2025 that CSV export would launch next quarter.';
      const result = (original: string) => draft([{ original }, { original: olderRelease }]);
      expect(result(newForecast).features).toEqual([]);
      expect(result(oldForecast).features[0]?.availability?.stage).toBe('RELEASED');
    });

    it('uses the announcement date when a forecast separately gives the scheduled launch date', () => {
      const forecast = 'On January 1, 2020, Linear announced the general availability of CSV export on April 2, 2020.';
      const current = 'On March 1, 2020, Linear officially released CSV export after the announcement.';
      const result = (original: string) => draft([{ original: forecast }, { original }]);
      expect(result(current).features[0]?.availability?.stage).toBe('RELEASED');
      expect(result(current.replace('March 1, 2020', 'December 1, 2019')).features).toEqual([]);
    });

    it('recognizes an attributable Korean release naming the feature with its object particle', () => {
      const original = 'Linear는 CSV 내보내기 기능을 2020년 3월 1일에 출시할 예정입니다.';
      const current = 'Linear는 2020년 4월 2일에 CSV 내보내기 기능을 모든 고객에게 정식 출시했습니다.';
      const result = draft([{ original }, { original: current }], false, 'CSV 내보내기');
      expect(result.features[0]?.availability).toMatchObject({ stage: 'RELEASED', anchor: { excerpt: current } });
    });

    it('reviews the actual release scope and keeps a broader forecast in the history', () => {
      const current = { original: iosLaunch, summary: 'CSV export is available on iOS.' };
      expect(draft([current, { original: scheduled }]).features[0]?.availability?.stage).toBe('RELEASED');
      const broader = 'Linear CSV export launches on all platforms on March 1, 2020.';
      expect(draft([current, { original: broader }]).features[0]?.availability).toMatchObject({
        stage: 'RELEASED',
        anchor: { excerpt: iosLaunch },
        historicalAnchors: [{ excerpt: broader }],
      });
      expect(
        draft([{ ...current, summary: 'CSV export is available on all platforms.' }, { original: broader }]).features
      ).toEqual([]);
    });

    it('keeps an undated standalone scope from expanding a sourced iOS-only release', () => {
      const original = 'On April 2, 2020, Linear CSV export became generally available on iOS only.';
      const summary = 'CSV export is available on Android.';
      const scope = 'Linear CSV export is available on iOS and Android.';
      const result = draft([{ original, summary }, { original: iosBeta }, { original: scope, scope: true }]);
      expect(result.features).toEqual([]);
      expect(result.heldFeatures?.[0]?.scopeAnchors).toEqual(
        expect.arrayContaining([expect.objectContaining({ excerpt: scope })])
      );
    });

    it('reviews an official release under a correctly scoped feature name', () => {
      const quotes = [
        { original: iosLaunch, summary: 'Export rows to CSV.', sourceName: 'CSV export' },
        { original: scheduled },
      ];
      expect(draft(quotes, false, 'CSV export (iOS)').features[0]).toMatchObject({
        name: 'CSV export (iOS)',
        availability: { stage: 'RELEASED' },
      });
      expect(draft(quotes, false, 'CSV export (Android)').features).toEqual([]);
    });

    it.each(['CSV export (Android)', 'CSV export for Android', 'CSV export on Android'])(
      'finds the official beta behind a platform-qualified proposal (%s)',
      featureName => {
        const neutral = 'Linear CSV export lets users download issues.';
        const beta = 'On May 1, 2020, Linear CSV export entered private beta on Android.';
        const current = 'On June 2, 2020, Linear released CSV export on Android.';
        const evidence = [
          { original: neutral, summary: 'Download issues.' },
          { original: beta, uncited: true },
        ];
        const held = draft(evidence, false, featureName);
        expect(held.features).toEqual([]);
        expect(held.heldFeatures?.[0]?.availability).toMatchObject({
          stage: 'LIMITED_BETA',
          anchor: { excerpt: beta },
        });
        expect(draft([...evidence, { original: current }], false, featureName).features[0]?.availability?.stage).toBe(
          'RELEASED'
        );
      }
    );

    it.each(['products', 'pr%6Fducts'])(
      'does not treat a sibling product’s release page as proof for the target (%s)',
      directory => {
        const originalUrl = 'https://linear.app/products/linear/';
        const earlier = { original: beta, url: originalUrl + 'changelog/beta' };
        const actual = { original: release, title: 'Linear Pro release notes' };
        const sibling = draft(
          [earlier, { ...actual, url: `https://linear.app/${directory}/linear-pro/changelog/april` }],
          false,
          'CSV export',
          originalUrl
        );
        expect(sibling.features).toEqual([]);
        expect(sibling.heldFeatures?.[0]?.availability?.stage).toBe('LIMITED_BETA');
        expect(
          draft([earlier, { ...actual, url: originalUrl + 'changelog/april' }], false, 'CSV export', originalUrl)
            .features[0]?.availability?.stage
        ).toBe('RELEASED');
      }
    );

    it('retires an earlier platform launch when a later release explicitly excludes it', () => {
      const android = 'On March 1, 2020, Linear launched CSV export on Android.';
      const ios = 'On April 2, 2020, Linear CSV export became generally available on iOS only.';
      const result = draft([{ original: ios, summary: 'CSV export is available on iOS.' }, { original: android }]);
      expect(result.features[0]?.anchors.map(anchor => anchor.excerpt)).toEqual([ios]);
      expect(result.features[0]?.availability?.historicalAnchors?.map(anchor => anchor.excerpt)).toEqual([android]);
      expect(
        draft([{ original: ios, summary: 'CSV export is available on Android.' }, { original: android }]).features
      ).toEqual([]);
    });

    it('ignores uncited holds from an explicitly different product path', () => {
      const originalUrl = 'https://linear.app/products/linear/';
      const laterBeta = 'On May 1, 2020, Linear CSV export entered private beta.';
      const result = draft(
        [
          { original: release, url: originalUrl + 'changelog/april' },
          {
            original: laterBeta,
            url: 'https://linear.app/pr%6Fducts/linear-pro/changelog/may',
            uncited: true,
          },
        ],
        false,
        'CSV export',
        originalUrl
      );
      expect(result.features[0]?.availability?.stage).toBe('RELEASED');
      expect(result.heldFeatures).toBeUndefined();
    });

    it('offers a formal release that explicitly covers both named platforms', () => {
      const original = 'On April 2, 2020, Linear released CSV export for both iOS and Android.';
      const result = draft([{ original, summary: 'Export rows on iOS and Android.' }, { original: scheduled }]);
      expect(result.features[0]?.availability).toMatchObject({ stage: 'RELEASED', anchor: { excerpt: original } });
    });

    it('resolves a scoped beta once separate official launches cover each supported platform', () => {
      const multiPlatformBeta = 'On March 1, 2020, Linear CSV export entered private beta on iOS and Android.';
      const android = 'On June 2, 2020, Linear launched CSV export for Android.';
      const actual = [
        { original: iosLaunch, summary: 'Export rows on iOS and Android.' },
        { original: multiPlatformBeta },
      ];
      expect(draft(actual).features).toEqual([]);
      const confirmed = draft([...actual, { original: android }]).features[0];
      expect(confirmed?.availability).toMatchObject({
        stage: 'RELEASED',
        historicalAnchors: [{ excerpt: multiPlatformBeta }],
      });
      expect(confirmed?.anchors.map(anchor => anchor.excerpt)).toEqual(expect.arrayContaining([iosLaunch, android]));
      const older = 'On February 2, 2020, Linear launched CSV export for iOS.';
      expect(draft([{ ...actual[0]!, original: older }, actual[1]!, { original: android }]).features).toEqual([]);
      expect(
        draft([...actual, { original: 'On June 2, 2020, Linear launched CSV export for Android only.' }]).features
      ).toEqual([]);
    });

    it('does not combine the platform and region from different punctuation-free release excerpts', () => {
      const prior = 'On March 1, 2020, Linear CSV export entered private beta for Android in Canada.';
      const ios = 'On April 2, 2020, Linear launched CSV export for iOS in Canada';
      const android = 'On June 2, 2020, Linear launched CSV export for Android in the United States';
      const result = draft([{ original: prior }, { original: ios }, { original: android }]);
      expect(result.features).toEqual([]);
      expect(result.heldFeatures?.[0]?.availability?.stage).toBe('LIMITED_BETA');
    });

    it('combines an attached beta audience with its platform before comparing later launches', () => {
      const betaStart = 'On March 1, 2020, Linear CSV export entered private beta on Android.';
      const prior = betaStart + ' Only workspace admins in Canada can participate.';
      const ios = 'On April 2, 2020, Linear launched CSV export for iOS in Canada.';
      const android = 'On June 2, 2020, Linear launched CSV export for Android in the United States.';
      const result = draft([{ original: prior, excerpt: betaStart }, { original: ios }, { original: android }]);
      expect(result.features).toEqual([]);
      expect(result.heldFeatures?.[0]?.availability?.anchor.excerpt).toBe(prior);
    });

    it('keeps the attached plan tied to the beta platform and region', () => {
      const betaStart = 'On March 1, 2020, Linear CSV export entered private beta for Android in Canada.';
      const prior = betaStart + ' Only workspace admins on the Enterprise plan can participate.';
      const ios = 'On April 2, 2020, Linear launched CSV export for iOS on the Enterprise plan in Canada.';
      const android = 'On June 2, 2020, Linear launched CSV export for Android on the Team plan in Canada.';
      const result = draft([{ original: prior, excerpt: betaStart }, { original: ios }, { original: android }]);
      expect(result.features).toEqual([]);
      expect(result.heldFeatures?.[0]?.availability?.anchor.excerpt).toBe(prior);
    });

    it('uses a regional qualifier attached to the same official launch', () => {
      const prior = 'On March 1, 2020, Linear CSV export entered private beta on iOS in Canada.';
      const launch = 'On April 2, 2020, Linear launched CSV export on iOS.';
      const scope = 'This feature is available in Canada.';
      const result = draft([
        { original: launch + ' ' + scope, excerpt: launch, summary: 'CSV export is available on iOS in Canada.' },
        { original: prior },
      ]);
      expect(result.features[0]?.availability).toMatchObject({
        stage: 'RELEASED',
        anchor: { excerpt: launch + ' ' + scope },
      });
    });

    it('reviews a completed scoped go-live after beta', () => {
      const ios = 'On April 2, 2020, Linear CSV export went live on iOS.';
      expect(draft([{ original: iosBeta }, { original: ios }]).features[0]?.availability).toMatchObject({
        stage: 'RELEASED',
        anchor: { excerpt: ios },
      });
    });

    it('uses the actual report date when a release claims to follow an announcement', () => {
      const forecast = 'Linear said on May 1, 2020 that CSV export would launch next quarter.';
      const older = 'On April 2, 2020, Linear officially released CSV export after the announcement.';
      const result = draft([{ original: forecast }, { original: older }]);
      expect(result.features).toEqual([]);
      expect(result.heldFeatures?.[0]?.availability?.stage).toBe('PLANNED');
      const trailingDate = 'Linear CSV export will launch next quarter, Linear said on May 1, 2020.';
      expect(draft([{ original: trailingDate }, { original: older }]).features).toEqual([]);
    });

    it.each([
      'We plan to launch it next month.',
      'We will launch it next month.',
      'We are planning to launch it next month.',
    ])('keeps a first-person forecast referring to the feature in the cited passage (%s)', forecast => {
      const capability = 'Linear CSV export lets you export issue rows.';
      const result = draft([{ original: capability + ' ' + forecast, excerpt: capability }]);
      expect(result.features).toEqual([]);
      expect(result.heldFeatures?.[0]?.availability).toMatchObject({
        stage: 'PLANNED',
        anchor: { excerpt: expect.stringContaining(forecast) },
      });
    });

    it('uses a same-day formal release after a forecast with a leading scheduled date', () => {
      const forecast = 'On March 1, 2020, Linear launches CSV export.';
      const actual = 'On March 1, 2020, Linear released CSV export to all customers.';
      const result = draft([{ original: forecast }, { original: actual }]);
      expect(result.features[0]?.availability).toMatchObject({
        stage: 'RELEASED',
        anchor: { excerpt: actual },
        historicalAnchors: [{ excerpt: forecast }],
      });
    });

    it('recognizes a scoped launch for platform users and requires evidence for every claimed platform', () => {
      const ios = 'On April 2, 2020, Linear launched CSV export for iOS users.';
      expect(draft([{ original: iosBeta }, { original: ios }]).features[0]?.availability?.stage).toBe('RELEASED');
      const android = 'On April 2, 2020, Linear released CSV export to Android users.';
      const summary = 'CSV export is available to iOS and Android users.';
      expect(draft([{ original: android, summary }, { original: androidBeta }]).features).toEqual([]);
      const both = 'On April 2, 2020, Linear released CSV export to iOS and Android users.';
      expect(draft([{ original: both, summary }, { original: androidBeta }]).features[0]?.availability?.stage).toBe(
        'RELEASED'
      );
    });

    it('uses the same platform for mobile app beta scope, releases, and exclusions', () => {
      const betaOnIOS = 'On March 1, 2020, Linear CSV export entered private beta on the iOS app.';
      expect(draft([{ original: betaOnIOS }, { original: iosLaunch }]).features[0]?.availability?.stage).toBe(
        'RELEASED'
      );
      const betaOnAndroid = 'On March 1, 2020, Linear CSV export entered private beta on the Android app.';
      const launch = 'On April 2, 2020, Linear launched CSV export.';
      const denied = launch + ' This feature is not available on Android.';
      const result = draft([{ original: betaOnAndroid }, { original: denied, excerpt: launch }]);
      expect(result.features).toEqual([]);
      expect(result.heldFeatures?.[0]?.availability?.stage).toBe('LIMITED_BETA');
    });

    it('preserves the role when a launch names a limited platform audience', () => {
      const launch = 'On April 2, 2020, Linear launched CSV export for iOS workspace administrators.';
      const narrow = 'CSV export is available to iOS workspace admins.';
      const broad = 'CSV export is available to iOS users.';
      expect(draft([{ original: launch, summary: broad }]).features).toEqual([]);
      expect(
        draft([{ original: launch, summary: 'CSV export is available to all workspace administrators.' }]).features
      ).toEqual([]);
      expect(draft([{ original: launch, summary: 'Workspace members can use CSV export.' }]).features).toEqual([]);
      expect(
        draft([{ original: launch, summary: '워크스페이스 멤버는 CSV 파일을 내보낼 수 있습니다.' }]).features
      ).toEqual([]);
      expect(
        draft([{ original: launch, summary: '워크스페이스 관리자는 CSV 파일을 내보낼 수 있습니다.' }]).features[0]
          ?.availability?.stage
      ).toBe('RELEASED');
      for (const summary of [
        'CSV export is available to iOS workspace administrators and members.',
        'CSV export is available to iOS workspace administrators or members.',
        'Anyone can use CSV export.',
        '누구나 CSV 파일을 내보낼 수 있습니다.',
      ]) {
        expect(draft([{ original: launch, summary }]).features).toEqual([]);
      }
      expect(draft([{ original: launch, summary: 'CSV export is available to workspace members.' }]).features).toEqual(
        []
      );
      expect(draft([{ original: launch, summary: narrow }]).features[0]?.availability?.stage).toBe('RELEASED');
      const earlier = 'On March 1, 2020, Linear CSV export entered private beta for iOS workspace admins.';
      expect(
        draft([{ original: launch, summary: narrow }, { original: earlier }]).features[0]?.availability?.stage
      ).toBe('RELEASED');
      expect(draft([{ original: launch, summary: narrow }, { original: iosBeta }]).features).toEqual([]);
    });

    it('keeps a release copy within an explicitly stated workspace role when no platform is named', () => {
      const original =
        'On April 2, 2020, Linear released CSV export, enabling only workspace administrators to use it.';
      expect(draft([{ original, summary: 'Workspace members can use CSV export.' }]).features).toEqual([]);
      expect(draft([{ original, summary: 'Non-administrators can use CSV export.' }]).features).toEqual([]);
      expect(
        draft([{ original, summary: 'Workspace administrators and members can use CSV export.' }]).features
      ).toEqual([]);
      expect(
        draft([{ original, summary: 'Workspace administrators can use CSV export.' }]).features[0]?.availability?.stage
      ).toBe('RELEASED');
      const guide = 'Linear CSV export documentation is available to all customers.';
      expect(
        draft([{ original, summary: 'CSV export is available to all customers.' }, { original: guide }]).features
      ).toEqual([]);
    });

    it('attaches a role prerequisite that immediately follows a release', () => {
      const launch = 'On April 2, 2020, Linear released CSV export.';
      const original = launch + ' This feature requires workspace administrator privileges.';
      const result = (summary: string) => draft([{ original, excerpt: launch, summary }]);
      expect(result('Workspace members can use CSV export.').features).toEqual([]);
      expect(result('Workspace administrators can use CSV export.').features[0]?.availability).toMatchObject({
        stage: 'RELEASED',
        anchor: { excerpt: original },
      });
    });

    it.each([
      'This feature requires a workspace administrator.',
      'This feature requires workspace administrator privileges.',
      'This feature needs workspace administrator privileges.',
      'Workspace administrator privileges are required.',
      'Linear CSV export requires workspace administrator privileges.',
    ])('preserves a prerequisite within a workspace-wide release (%s)', requirement => {
      const launch = 'On April 2, 2020, Linear released CSV export to all workspaces.';
      const original = launch + ' ' + requirement;
      const result = (summary: string) => draft([{ original, excerpt: launch, summary }]);
      expect(result('Anyone can use CSV export.').features).toEqual([]);
      expect(result('Workspace members can use CSV export.').features).toEqual([]);
      expect(result('CSV export is available to every workspace member.').features).toEqual([]);
      expect(result('Workspace administrators can use CSV export.').features[0]?.availability).toMatchObject({
        stage: 'RELEASED',
        anchor: { excerpt: original },
      });
    });

    it('uses a named role prerequisite from another excerpt of the same release source', () => {
      const launch = 'On April 2, 2020, Linear released CSV export to all workspaces.';
      const condition = 'Linear CSV export requires workspace administrator privileges.';
      const result = (summary: string) => draft([{ original: launch, extraSnippets: [condition], summary }]);
      expect(result('Workspace members can use CSV export.').features).toEqual([]);
      expect(result('Workspace administrators can use CSV export.').features[0]).toMatchObject({
        availability: { stage: 'RELEASED' },
        scopeAnchors: [expect.objectContaining({ excerpt: condition })],
      });
    });

    it('verifies role entitlements separately for each plan in a proposal', () => {
      const enterprise =
        'On April 2, 2020, Linear launched CSV export for iOS workspace administrators on the Enterprise plan.';
      const business = 'On June 2, 2020, Linear launched CSV export for iOS workspace members on the Business plan.';
      const result = (summary: string) => draft([{ original: enterprise, summary }, { original: business }]);
      expect(
        result('iOS workspace members can use CSV export on the Enterprise plan and on the Business plan.').features
      ).toEqual([]);
      expect(
        result('iOS workspace members can use CSV export on the Business plan.').features[0]?.availability?.stage
      ).toBe('RELEASED');
      expect(
        result('iOS workspace administrators can use CSV export on the Enterprise plan.').features[0]?.availability
          ?.stage
      ).toBe('RELEASED');
    });

    it('retains a named cohort denial alongside otherwise broad access', () => {
      const original = release + ' API developers are not eligible.';
      const result = (summary: string) => draft([{ original, excerpt: release, summary }]);
      expect(result('API developers can use CSV export.').features).toEqual([]);
      expect(result('Anyone can use CSV export.').features).toEqual([]);
      expect(result('Workspace members can use CSV export.').features[0]?.availability).toMatchObject({
        stage: 'RELEASED',
        anchor: { excerpt: original },
      });
    });

    it.each(['This feature is unavailable', 'Unavailable'])('honors an attached audience denial (%s)', denial => {
      const launch = 'On April 2, 2020, Linear CSV export became generally available.';
      const original = launch + ` ${denial} to workspace members.`;
      const result = draft([{ original, excerpt: launch, summary: 'Workspace members can use CSV export.' }]);
      expect(result.features).toEqual([]);
      expect(result.heldFeatures?.[0]?.availability?.anchor.excerpt).toBe(original);
    });

    it('retains each current launch’s separate prerequisite', () => {
      const ios = 'On April 2, 2020, Linear CSV export became generally available on iOS.';
      const android = 'On June 2, 2020, Linear CSV export became generally available on Android.';
      const condition = 'Linear CSV export requires workspace administrator privileges.';
      const result = (summary: string) =>
        draft([{ original: ios, extraSnippets: [condition], summary }, { original: android }]);
      expect(result('CSV export is available to iOS workspace members.').features).toEqual([]);
      expect(result('CSV export is available to iOS workspace administrators.').features[0]).toMatchObject({
        availability: { stage: 'RELEASED' },
        scopeAnchors: expect.arrayContaining([expect.objectContaining({ excerpt: condition })]),
      });
    });

    it.each([false, true])('shares a prerequisite between citations of the same launch (inline %s)', inline => {
      const launch = 'On April 2, 2020, Linear CSV export became generally available on iOS.';
      const proof = inline
        ? { original: launch + ' This feature requires workspace administrator privileges.', excerpt: launch }
        : { original: launch, extraSnippets: ['Linear CSV export requires workspace administrator privileges.'] };
      const result = (summary: string) => draft([{ ...proof, summary }, { original: launch }]);
      expect(result('CSV export is available to iOS workspace members.').features).toEqual([]);
      expect(result('CSV export is available to iOS workspace administrators.').features[0]?.availability?.stage).toBe(
        'RELEASED'
      );
    });

    it('requires publisher evidence for the full scope of a repeated launch', () => {
      const launch = 'On April 2, 2020, Linear released CSV export.';
      const result = (external: boolean) =>
        draft([
          { original: androidBeta, summary: 'Exports rows to CSV.' },
          { original: launch + ' This feature is available on iOS.', excerpt: launch },
          { original: launch + ' This feature is available on Android.', excerpt: launch, external },
        ]);

      expect(result(true).features).toEqual([]);
      expect(result(true).heldFeatures?.[0]?.availability?.stage).toBe('LIMITED_BETA');
      expect(result(false).features[0]?.availability?.stage).toBe('RELEASED');
    });

    it.each(['moved', 'transitioned'])('retains conflicting scope on an undated launch report (%s)', wording => {
      const launch = 'Linear CSV export moved from private beta to general availability.';
      const externalLaunch = launch.replace('moved', wording);
      const publishedScope = 'This feature is available on iOS and Android.';
      const resultFor = (externalScope: string) =>
        draft([
          { original: androidBeta, summary: 'Export rows to CSV.' },
          { original: launch + ' ' + publishedScope, excerpt: launch },
          { original: externalLaunch + ' ' + externalScope, excerpt: externalLaunch, external: true },
        ]);
      expect(resultFor('This feature is only available on iOS.').features).toEqual([]);
      expect(resultFor(publishedScope).features[0]?.availability?.stage).toBe('RELEASED');
    });

    it('retains overlapping role grants and denials from the same launch', () => {
      const launch = 'On April 2, 2020, Linear released CSV export.';
      const publisher = 'This feature requires workspace administrator privileges.';
      const resultFor = (condition: string) =>
        draft([
          { original: scheduled, summary: 'Workspace administrators can use CSV export.' },
          { original: launch + ' ' + publisher, excerpt: launch },
          { original: launch + ' ' + condition, excerpt: launch, external: true },
        ]);
      expect(resultFor('This feature is not available to workspace administrators.').features).toEqual([]);
      expect(resultFor(publisher).features[0]?.availability?.stage).toBe('RELEASED');
    });

    it('requires publisher evidence for an audience named only by a separate online source', () => {
      const previous = 'On March 1, 2020, Linear CSV export entered private beta for iOS workspace admins.';
      const launch = 'On April 2, 2020, Linear released CSV export for iOS.';
      const condition = 'Linear CSV export requires workspace administrator privileges.';
      const result = (external: boolean) =>
        draft([
          { original: previous, summary: 'Export rows to CSV.' },
          { original: launch },
          { original: condition, scope: true, external },
        ]);
      expect(result(true).features).toEqual([]);
      expect(result(false).features[0]?.availability?.stage).toBe('RELEASED');
    });

    it('retains a contradicted beta hold when one source repeats the same launch without the exclusion', () => {
      const previous = 'On March 1, 2020, Linear CSV export entered private beta for iOS.';
      const launch = 'On April 2, 2020, Linear CSV export became generally available on iOS.';
      const exclusion = 'Linear CSV export is not available on iOS.';
      const result = draft([
        { original: previous, summary: 'CSV export is available on iOS.' },
        { original: launch, extraSnippets: [exclusion] },
        { original: launch },
      ]);
      expect(result.features).toEqual([]);
      expect(result.heldFeatures?.[0]).toMatchObject({
        availability: { stage: 'LIMITED_BETA' },
        anchors: expect.arrayContaining([expect.objectContaining({ excerpt: exclusion })]),
      });
    });

    it.each(['', ' This feature is available on iOS and Android.'])(
      'does not clear an Android beta using a duplicate citation of the iOS-only launch (%s)',
      additionalScope => {
        const launch = 'On April 2, 2020, Linear released CSV export.';
        const result = draft([
          { original: androidBeta, summary: 'Export issue rows to CSV.' },
          { original: launch + ' This feature is only available on iOS.', excerpt: launch },
          { original: launch + additionalScope, excerpt: launch },
        ]);
        expect(result.features).toEqual([]);
        expect(result.heldFeatures?.[0]?.availability?.stage).toBe('LIMITED_BETA');
      }
    );

    it('keeps a forecast on hold when one same-launch citation denies the declared platform', () => {
      const launch = 'On April 2, 2020, Linear CSV export became generally available on iOS.';
      const denial = 'This feature is not available on iOS.';
      const result = draft([
        { original: scheduled, summary: 'CSV export is available on iOS.' },
        { original: launch + ' ' + denial, excerpt: launch },
        { original: launch },
      ]);
      expect(result.features).toEqual([]);
      expect(result.heldFeatures?.[0]?.anchors).toContainEqual(
        expect.objectContaining({ excerpt: launch + ' ' + denial })
      );
    });

    it.each([
      'On April 2, 2020, Linear CSV export became generally available on iOS only.',
      'On April 2, 2020, Linear launched CSV export on iOS only.',
    ])('retains a hold when differently worded same-day launches disagree (%s)', restricted => {
      const broad = 'On April 2, 2020, Linear CSV export became generally available on iOS and Android.';
      const result = draft([
        { original: androidBeta, summary: 'CSV export is available on Android.' },
        { original: broad },
        { original: restricted },
      ]);
      expect(result.features).toEqual([]);
      expect(result.heldFeatures?.[0]?.availability?.stage).toBe('LIMITED_BETA');
    });

    it('uses verified title dates when differently worded same-day releases disagree', () => {
      const title = 'On April 2, 2020, Linear CSV export reached general availability.';
      const broad = 'Linear CSV export became generally available on iOS and Android.';
      const restricted = 'Linear launched CSV export on iOS only.';
      const quotes = [
        { original: androidBeta, summary: 'Export rows to CSV.' },
        { original: broad, title },
      ];
      expect(draft(quotes).features[0]?.availability?.stage).toBe('RELEASED');
      const result = draft([...quotes, { original: restricted, title }]);
      expect(result.features).toEqual([]);
      expect(result.heldFeatures?.[0]?.availability?.stage).toBe('LIMITED_BETA');
    });

    it('keeps a same-day denial attached when the other launch quote uses a different release verb', () => {
      const launch = 'On April 2, 2020, Linear CSV export became generally available on iOS.';
      const other = 'On April 2, 2020, Linear launched CSV export on iOS.';
      const result = draft([
        { original: scheduled, summary: 'CSV export is available on iOS.' },
        { original: launch + ' This feature is not available on iOS.', excerpt: launch },
        { original: other },
      ]);
      expect(result.features).toEqual([]);
    });

    it.each([false, true])('holds a global launch with a contradictory Canada-only restriction (%s)', duplicate => {
      const launch = 'On April 2, 2020, Linear released CSV export globally.';
      const restriction = 'This feature is only available in Canada.';
      const quotes = [{ original: launch + ' ' + restriction, excerpt: launch, summary: 'Export issue rows to CSV.' }];
      if (duplicate) quotes.push({ original: launch, excerpt: launch, summary: quotes[0]!.summary });
      const result = draft(quotes);
      expect(result.features).toEqual([]);
      expect(result.heldFeatures?.[0]?.anchors).toContainEqual(
        expect.objectContaining({ excerpt: launch + ' ' + restriction })
      );
    });

    it('does not use rejected newer launch reports to widen an older confirmed launch', () => {
      const earlier = 'On March 1, 2020, Linear launched CSV export on iOS.';
      const broad = 'On April 2, 2020, Linear CSV export became generally available on iOS and Android.';
      const restricted = 'On April 2, 2020, Linear launched CSV export on iOS only.';
      const result = draft([
        { original: earlier, summary: 'CSV export is available on Android.' },
        { original: broad },
        { original: restricted },
      ]);
      expect(result.features).toEqual([]);
      expect(result.heldFeatures?.[0]?.anchors).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ excerpt: broad }),
          expect.objectContaining({ excerpt: restricted }),
        ])
      );
    });

    it('does not clear a Canada beta using a worldwide report contradicted on the same day', () => {
      const previous = 'On March 1, 2020, Linear CSV export entered private beta in Canada.';
      const global = 'On April 2, 2020, Linear released CSV export worldwide.';
      const qualified = 'On April 2, 2020, Linear CSV export became generally available.';
      const result = draft([
        { original: previous, summary: 'Export issue rows to CSV.' },
        { original: global },
        { original: qualified + ' This feature is not available in Canada.', excerpt: qualified },
      ]);
      expect(result.features).toEqual([]);
      expect(result.heldFeatures?.[0]?.availability?.stage).toBe('LIMITED_BETA');
    });

    it('requires the later release to cover scope from a separate beta excerpt', () => {
      const additionalScope = 'Linear CSV export is available on Android for beta participants.';
      const launch = 'On April 2, 2020, Linear CSV export became generally available on iOS only.';
      const result = draft([
        { original: iosBeta, extraSnippets: [additionalScope], summary: 'CSV export is available on iOS.' },
        { original: launch },
      ]);
      expect(result.features).toEqual([]);
      expect(result.heldFeatures?.[0]?.availability?.stage).toBe('LIMITED_BETA');
    });

    it('checks whether a regional launch includes the country in the earlier beta', () => {
      const previous = 'On March 1, 2020, Linear CSV export entered private beta in Canada.';
      const release = 'On April 2, 2020, Linear released CSV export to all users in North America.';
      expect(draft([{ original: previous }, { original: release }]).features[0]?.availability?.stage).toBe('RELEASED');
      const launch = 'On April 2, 2020, Linear released CSV export.';
      const excluded = launch + ' This feature is not available in North America.';
      const result = draft([
        { original: previous },
        { original: excluded, excerpt: launch, summary: 'Export rows to CSV.' },
      ]);
      expect(result.features).toEqual([]);
      expect(result.heldFeatures?.[0]?.availability?.stage).toBe('LIMITED_BETA');
    });

    it('allows a country-specific summary for a regional launch that covers the earlier beta', () => {
      const previous = 'On March 1, 2020, Linear CSV export entered private beta in Canada.';
      const release = 'On April 2, 2020, Linear released CSV export to all users in North America.';
      const summary = 'CSV export is available in Canada.';
      const result = draft([{ original: previous, summary }, { original: release }]);
      expect(result.features[0]?.availability).toMatchObject({ stage: 'RELEASED', anchor: { excerpt: release } });
    });

    it('retires a country-specific launch when a newer report excludes its region', () => {
      const previous = 'On April 2, 2020, Linear launched CSV export in Canada.';
      const launch = 'On June 2, 2020, Linear launched CSV export.';
      const excluded = launch + ' This feature is not available in North America.';
      const summary = 'CSV export is available in Canada.';
      const result = draft([
        { original: previous, summary },
        { original: excluded, excerpt: launch },
      ]);
      expect(result.features).toEqual([]);
    });

    it('does not use a regional release to assert availability in a country it excludes', () => {
      const launch = 'On April 2, 2020, Linear released CSV export to all users in North America.';
      const original = launch + ' This feature is not available in Canada.';
      const result = (summary: string) => draft([{ original, excerpt: launch, summary }]);
      expect(result('CSV export is available in Canada.').features).toEqual([]);
      expect(result('CSV export is available in the United States.').features[0]?.availability?.stage).toBe('RELEASED');
    });

    it('preserves an EU exclusion when reviewing a prior German beta', () => {
      const previous = 'On March 1, 2020, Linear CSV export entered private beta in Germany.';
      const launch = 'On April 2, 2020, Linear released CSV export worldwide.';
      const original = launch + ' This feature is not available in the EU.';
      const result = draft([{ original: previous }, { original, excerpt: launch }]);
      expect(result.features).toEqual([]);
      expect(result.heldFeatures?.[0]?.availability?.stage).toBe('LIMITED_BETA');
    });

    it('preserves a Spain exception in a release summary covering Europe', () => {
      const launch = 'On April 2, 2020, Linear released CSV export to all users in Europe.';
      const original = launch + ' This feature is not available in Spain.';
      const result = (summary: string) => draft([{ original, excerpt: launch, summary }]);
      expect(result('CSV export is available in Europe.').features).toEqual([]);
      expect(result('CSV export is available in France.').features[0]?.availability?.stage).toBe('RELEASED');
    });

    it.each([
      ['South Korea', '다만 이 기능은 한국에서는 제공되지 않습니다.'],
      ['India', '다만 이 기능은 인도에서는 제공되지 않습니다.'],
      ['South Korea', '다만 한국에서는 제공되지 않습니다.'],
      ['India', 'Not available in India.'],
    ])('preserves a geographic exception stated in a release qualifier (%s, %s)', (region, qualifier) => {
      const regionalBeta = `On March 1, 2020, Linear CSV export entered private beta in ${region}.`;
      const original = release + ' ' + qualifier;
      const result = draft([{ original: regionalBeta }, { original, excerpt: release }]);
      expect(result.features).toEqual([]);
      expect(result.heldFeatures?.[0]?.availability?.stage).toBe('LIMITED_BETA');
      const canada = 'On March 1, 2020, Linear CSV export entered private beta in Canada.';
      expect(draft([{ original: canada }, { original, excerpt: release }]).features[0]?.availability?.stage).toBe(
        'RELEASED'
      );
    });

    it('keeps a beta held when a Korean continuation narrows the launch to a different country', () => {
      const previous = 'On March 1, 2020, Linear CSV export entered private beta in Canada.';
      const original = release + ' 다만 이 기능은 한국에서만 제공됩니다.';
      const result = draft([{ original: previous }, { original, excerpt: release }]);
      expect(result.features).toEqual([]);
      expect(result.heldFeatures?.[0]?.availability?.stage).toBe('LIMITED_BETA');
    });

    it('keeps a Canadian beta on hold when the release is unavailable outside the United States', () => {
      const original = release + ' Not available outside the United States.';
      const resultFor = (region: string) =>
        draft([
          { original: `On March 1, 2020, Linear CSV export entered private beta in ${region}.` },
          { original, excerpt: release },
        ]);

      expect(resultFor('Canada').heldFeatures?.[0]?.availability?.stage).toBe('LIMITED_BETA');
      expect(resultFor('United States').features[0]?.availability?.stage).toBe('RELEASED');
    });

    it('retains a release qualifier when the named market cannot be resolved', () => {
      const original = release + ' Not available outside APAC.';
      const result = draft([{ original: canadaBeta }, { original, excerpt: release }]);
      expect(result.features).toEqual([]);
      expect(result.heldFeatures?.[0]?.anchors).toEqual(
        expect.arrayContaining([expect.objectContaining({ excerpt: original })])
      );
    });

    it('requires all-customer release copy to carry a stated country exception', () => {
      const launch = 'On April 2, 2020, Linear released Pinned filters to all customers.';
      const original = launch + ' Not available in Canada.';
      const resultFor = (summary: string) => draft([{ original, excerpt: launch, summary }], false, 'Pinned filters');

      expect(resultFor('Pinned filters is available to all customers.').features).toEqual([]);
      expect(
        resultFor('Pinned filters is available to all customers. It is not available in Canada.').features[0]
          ?.availability?.stage
      ).toBe('RELEASED');
    });

    it('keeps a Canadian beta on hold after a US-only graduation', () => {
      const previous =
        'On March 1, 2020, Linear CSV export entered private beta for invited Canadian workspace administrators.';
      const release =
        'On April 2, 2020, Linear CSV export left private beta and became generally available to all customers in the United States.';
      const result = draft([{ original: previous }, { original: release }]);
      expect(result.features).toEqual([]);
      expect(result.heldFeatures?.[0]?.availability?.stage).toBe('LIMITED_BETA');
    });

    it('requires worldwide copy to retain a stated country exception', () => {
      const launch = 'On April 2, 2020, Linear released CSV export worldwide.';
      const original = launch + ' This feature is not available in Canada.';
      const result = (summary: string) => draft([{ original, excerpt: launch, summary }]);
      expect(result('CSV export is available worldwide.').features).toEqual([]);
      expect(
        result('CSV export is available worldwide. It is not available in Canada.').features[0]?.availability?.stage
      ).toBe('RELEASED');
    });

    it('does not apply an iOS source’s separately cited scope to an independent Android launch', () => {
      const ios = 'On April 2, 2020, Linear launched CSV export for iOS.';
      const android = 'On June 2, 2020, Linear launched CSV export for Android.';
      const scope = 'Linear CSV export is available on iOS.';
      const result = draft([
        { original: ios, extraSnippets: [scope], summary: 'CSV export is available on Android.' },
        { original: android },
        { original: scope, scope: true, sourceIndex: 0 },
      ]);
      expect(result.features[0]?.availability).toMatchObject({ stage: 'RELEASED', anchor: { excerpt: android } });
    });

    it.each(['Linear CSV export is not available on Android.', 'Linear CSV export is capped at 100 rows per export.'])(
      'uses the release to prove access and retains its separate condition (%s)',
      condition => {
        const previous = 'On March 1, 2020, Linear CSV export entered private beta for iOS workspace administrators.';
        const original = 'On April 2, 2020, Linear launched CSV export for iOS workspace administrators.';
        const summary = 'CSV export is available to iOS workspace administrators.';
        expect(
          draft([
            { original: previous, summary },
            { original, extraSnippets: [condition] },
          ]).features[0]?.availability?.stage
        ).toBe('RELEASED');
      }
    );

    it('retains explicit audience and quota evidence in other snippets of a beta source', () => {
      const original = 'On March 1, 2020, Linear CSV export entered private beta.';
      const requirement = 'Linear CSV export requires workspace administrator privileges.';
      const cap = 'Linear CSV export is capped at 500 rows per day.';
      const result = draft([{ original, extraSnippets: [requirement, cap] }]);
      expect(result.features).toEqual([]);
      expect(result.heldFeatures?.[0]).toMatchObject({
        availability: { stage: 'LIMITED_BETA' },
        anchors: expect.arrayContaining([
          expect.objectContaining({ excerpt: requirement }),
          expect.objectContaining({ excerpt: cap }),
        ]),
      });
    });

    it('allows copy that separately states two supported platform and region pairs', () => {
      const ios = 'On April 2, 2020, Linear launched CSV export on iOS in Canada.';
      const android = 'On June 2, 2020, Linear launched CSV export on Android in the United States.';
      const summary =
        'CSV export is available on iOS in Canada. CSV export is available on Android in the United States.';
      expect(draft([{ original: ios, summary }, { original: android }]).features[0]?.availability?.stage).toBe(
        'RELEASED'
      );
      const swapped =
        'CSV export is available on iOS in the United States. CSV export is available on Android in Canada.';
      expect(draft([{ original: ios, summary: swapped }, { original: android }]).features).toEqual([]);
    });

    it('retains platform and region pairs joined in one availability statement', () => {
      const launch = 'On April 2, 2020, Linear released CSV export.';
      const original = launch + ' This feature is available on iOS in Canada, and on Android in the United States.';
      const result = (summary: string) => draft([{ original, excerpt: launch, summary }]);
      expect(result('CSV export is available on Android in Canada.').features).toEqual([]);
      expect(result('CSV export is available on iOS in the United States.').features).toEqual([]);
      expect(result('CSV export is available on Android in the United States.').features[0]?.availability?.stage).toBe(
        'RELEASED'
      );
    });

    it('uses an actual release that permits both named roles', () => {
      const original = 'On April 2, 2020, Linear launched CSV export for iOS workspace administrators and members.';
      const summary = 'CSV export is available to iOS workspace administrators and members.';
      expect(draft([{ original, summary }]).features[0]?.availability?.stage).toBe('RELEASED');
    });

    it('reads a statement about using an existing feature as capability evidence', () => {
      const original = 'Using Linear CSV export will let teams preserve issue rows.';
      const result = draft([{ original }]);
      expect(result.features[0]?.availability).toBeUndefined();
      expect(result.features[0]?.anchors[0]?.excerpt).toBe(original);
    });

    it('does not assign a record’s lifecycle wording to the feature that searches it', () => {
      const original = 'Linear Order search lets teams find shipped orders.';
      const result = draft([{ original, summary: 'Find shipped orders.' }], false, 'Order search');
      expect(result.features[0]).toMatchObject({ name: 'Order search', anchors: [{ excerpt: original }] });
      expect(result.features[0]?.availability).toBeUndefined();
    });

    describe.each([
      'On April 2, 2020, Linear launched CSV export for iOS workspace administrators.',
      'On April 2, 2020, Linear released CSV export, enabling only workspace administrators to use it.',
    ])('access roles from the launch (%s)', launch => {
      it.each([
        'Linear CSV export preserves all issue rows on iOS.',
        'Linear CSV export is documented for iOS users.',
        'Linear CSV export documentation helps iOS members understand export options.',
        'Linear CSV export documentation is available to iOS users.',
      ])('keeps the role restriction when a guide supplies the iOS context (%s)', guide => {
        const result = (summary: string) => draft([{ original: launch, summary }, { original: guide }]);
        expect(result('CSV export is available to iOS users.').features).toEqual([]);
        expect(result('CSV export is available to iOS workspace members.').features).toEqual([]);
        expect(result('CSV export is available to iOS workspace admins.').features[0]?.availability?.stage).toBe(
          'RELEASED'
        );
      });
    });

    it('rejects model responses that exceed the feature count limit', () => {
      const names = Array.from({ length: 9 }, (_, index) => `Custom report ${index + 1}`);
      expect(() =>
        draft(
          names.map(proposalName => ({ original: `Linear supports ${proposalName}.`, proposalName })),
          true
        )
      ).toThrow('리서치 결과의 features 값이 유효하지 않습니다.');
    });

    it('holds a proposal when a retained comparison explicitly cites its limited beta', () => {
      const payload = llmPayload();
      const capability = 'Linear supports CSV export of issue rows.';
      const comparison = 'Linear offers CSV export in private beta.';
      const requirement = 'Linear CSV export requires workspace administrator privileges.';
      const cap = 'Linear CSV export is capped at 500 rows per day.';
      const primary = { sourceId: 'docs', excerpt: capability, productNames: ['Linear'] };
      const external = { sourceId: 'review', excerpt: comparison, productNames: ['Linear'] };
      const result = ProductResearchService.buildDraftValidator({
        raw: {
          ...payload,
          features: [
            {
              ...payload.features[0],
              name: 'CSV export',
              summary: 'Export rows to CSV.',
              anchors: [primary],
              sourceComparisons: [{ kind: 'CONFLICT', featurePhrase: 'CSV export', anchors: [primary, external] }],
            },
          ],
        },
        originalUrl: 'https://linear.app/',
        sources: [
          source(),
          source({ id: 'docs', url: 'https://linear.app/docs/export', snippet: capability }),
          source({
            id: 'review',
            url: 'https://example.com/linear',
            hostname: 'example.com',
            relationToInput: 'EXTERNAL',
            snippet: comparison,
            extraSnippets: [requirement, cap],
          }),
        ],
        categories: [],
        model: 'test',
        promptVersion: 'research-v6',
      });
      expect(result.features).toEqual([]);
      expect(result.heldFeatures?.[0]).toMatchObject({
        availability: { stage: 'LIMITED_BETA', anchor: { excerpt: comparison } },
        anchors: expect.arrayContaining([
          expect.objectContaining({ excerpt: requirement }),
          expect.objectContaining({ excerpt: cap }),
        ]),
        sourceComparisons: [{ anchors: [{ excerpt: capability }, { excerpt: comparison, productScope: 'TARGET' }] }],
      });
    });

    it.each([false, true])('prefers supported copy from proposals citing the same release (%s)', reverse => {
      const original = 'On April 2, 2020, Linear CSV export became generally available on iOS only.';
      const summary = 'CSV export is available on iOS.';
      const proposals = [
        { original, sourceIndex: 0, summary: 'CSV export is available on Android.' },
        { original, sourceIndex: 0, summary },
      ];
      const result = draft(reverse ? proposals.reverse() : proposals, true);
      expect(result.features).toHaveLength(1);
      expect(result.features[0]).toMatchObject({ summary, availability: { stage: 'RELEASED' } });
      expect(result.heldFeatures).toBeUndefined();
    });

    it('offers supported copy that cites any current launch that covers a shared beta', () => {
      const early = 'On March 1, 2020, Linear CSV export entered private beta on iOS and Android.';
      const android = 'On June 2, 2020, Linear launched CSV export for Android.';
      const summary = 'CSV export is available on iOS.';
      const result = draft(
        [
          { original: early },
          { original: iosLaunch, summary },
          { original: android, summary: 'CSV export is available on Windows.' },
        ],
        true
      );
      expect(result.features[0]).toMatchObject({ summary, availability: { stage: 'RELEASED' } });
      expect(result.heldFeatures).toBeUndefined();
    });

    it('keeps a fully released beta in history after a later launch narrows support', () => {
      const early = 'On March 1, 2020, Linear CSV export entered private beta on iOS and Android.';
      const both = 'On April 2, 2020, Linear launched CSV export for iOS and Android.';
      const latest = 'On June 2, 2020, Linear CSV export became generally available on iOS only.';
      const result = (summary: string) =>
        draft([{ original: latest, summary }, { original: early }, { original: both }]);
      expect(result('CSV export is available on Android.').features).toEqual([]);
      expect(result('CSV export is available on iOS.').features[0]?.availability).toMatchObject({
        stage: 'RELEASED',
        anchor: { excerpt: latest },
        historicalAnchors: expect.arrayContaining([{ sourceId: 'claim-2', excerpt: both, productScope: 'TARGET' }]),
      });
    });

    it.each([
      'On April 2, 2020, Linear confirmed that CSV export is now generally available to all customers.',
      'On April 2, 2020, Linear confirmed CSV export is now generally available to all customers.',
      'On April 2, 2020, Linear introduced CSV export to all customers.',
      'On April 2, 2020, Linear released CSV export, enabling customers to download issue rows.',
    ])('verifies a dated official release statement (%s)', original => {
      expect(draft([{ original: scheduled }, { original }]).features[0]?.availability).toMatchObject({
        stage: 'RELEASED',
        anchor: { excerpt: original },
      });
    });

    it('keeps an adjacent official limit stated in the first person', () => {
      const original = beta + ' We cap it at 500 rows per day.';
      expect(draft([{ original, excerpt: beta }]).heldFeatures?.[0]?.availability?.anchor.excerpt).toBe(original);
    });

    it('does not apply the platform from a historical clause of the current release quote', () => {
      const original = 'Linear CSV export was in private beta on Android, but is now generally available on iOS only.';
      const result = (summary: string) => draft([{ original, summary }]);
      expect(result('CSV export is available on Android.').features).toEqual([]);
      const current = result('CSV export is available on iOS.').features[0];
      expect(current?.availability).toMatchObject({ stage: 'RELEASED', anchor: { excerpt: original } });
    });

    it('uses verified scopes for older launches that are still available', () => {
      const ios =
        'On April 2, 2020, Linear CSV export was in private beta on Android, but is now generally available on iOS.';
      const windows = 'On June 2, 2020, Linear launched CSV export for Windows.';
      const result = (summary: string) => draft([{ original: windows, summary }, { original: ios }]);
      expect(result('CSV export is available on Android.').features).toEqual([]);
      const supported = result('CSV export is available on iOS.').features[0];
      expect(supported?.availability?.stage).toBe('RELEASED');
      expect(supported?.anchors).toContainEqual(expect.objectContaining({ excerpt: ios }));
    });

    it('requires an asserted release date to match current release evidence', () => {
      const result = (summary: string) => draft([{ original: release, summary }]);
      expect(result('CSV export was released on May 2, 2020.').features).toEqual([]);
      expect(result('CSV export was released on April 2, 2020.').features[0]?.availability?.stage).toBe('RELEASED');
    });

    it.each(['became available on', 'has been available since', 'is available as of'])(
      'requires evidence for copy claiming a feature %s an explicit date',
      predicate => {
        const result = (date: string) => draft([{ original: release, summary: `CSV export ${predicate} ${date}.` }]);
        expect(result('May 2, 2020').features).toEqual([]);
        expect(result('April 2, 2020').features[0]?.availability?.stage).toBe('RELEASED');
      }
    );

    it.each([
      'CSV export became available DATE.',
      'CSV export became available on DATE and lets teams export issue rows.',
      'CSV export was released DATE.',
      'CSV export launched DATE.',
    ])('checks an explicit date when the availability copy is phrased as %s', template => {
      const result = (date: string) => draft([{ original: release, summary: template.replace('DATE', date) }]);
      expect(result('May 2, 2020').features).toEqual([]);
      expect(result('April 2, 2020').features[0]?.availability?.stage).toBe('RELEASED');
    });

    it('links a contrasting follow-up sentence to the named feature', () => {
      const limited = 'However, it remains in private beta for invited workspace administrators.';
      const original = release + ' ' + limited;
      const result = draft([{ original, excerpt: release }]);
      expect(result.features).toEqual([]);
      expect(result.heldFeatures?.[0]?.availability).toMatchObject({
        stage: 'LIMITED_BETA',
        anchor: { excerpt: original },
      });
      const other = 'However, Linear PDF export remains in private beta for invited workspace administrators.';
      expect(draft([{ original: release + ' ' + other, excerpt: release }]).features[0]?.availability?.stage).toBe(
        'RELEASED'
      );
    });

    it('only applies the quota quoted for the claimed release scope', () => {
      const ios =
        'On April 2, 2020, Linear officially launched CSV export for iOS, with a maximum of 500 rows per export.';
      const android =
        'On June 2, 2020, Linear officially launched CSV export for Android, with a maximum of 250 rows per export.';
      const result = (summary: string) => draft([{ original: android, summary }, { original: ios }]);
      expect(result('CSV export on Android is capped at 500 rows per export.').features).toEqual([]);
      expect(result('CSV export on Android is capped at 250 rows per export.').features[0]?.availability?.stage).toBe(
        'RELEASED'
      );
      expect(result('CSV export is capped at 500 rows per export.').features).toEqual([]);
    });

    it('ties a quota in the next sentence to the corresponding launch', () => {
      const ios = 'On June 2, 2020, Linear officially launched CSV export for iOS.';
      const cap = 'Each export is capped at 500 rows per export.';
      const android =
        'On April 2, 2020, Linear officially launched CSV export for Android, with a maximum of 250 rows per export.';
      const result = (summary: string) =>
        draft([{ original: `${ios} ${cap}`, excerpt: ios, summary }, { original: android }]);
      expect(result('CSV export on Android is capped at 500 rows per export.').features).toEqual([]);
      expect(result('CSV export on Android is capped at 250 rows per export.').features[0]?.availability?.stage).toBe(
        'RELEASED'
      );
      expect(result('CSV export on iOS is capped at 500 rows per export.').features[0]?.availability?.stage).toBe(
        'RELEASED'
      );
    });

    it.each([
      ['June', 'April'],
      ['April', 'June'],
    ])('ties a separately quoted quota to its own launch (%s iOS, %s Android)', (iosMonth, androidMonth) => {
      const ios = `On ${iosMonth} 2, 2020, Linear officially launched CSV export for iOS.`;
      const cap = 'Linear CSV export is capped at 500 rows per export.';
      const android = `On ${androidMonth} 2, 2020, Linear officially launched CSV export for Android, with a maximum of 250 rows per export.`;
      const result = (summary: string) =>
        draft([{ original: ios, extraSnippets: [cap], summary }, { original: android }]);
      expect(result('CSV export on Android is capped at 500 rows per export.').features).toEqual([]);
      expect(result('CSV export on Android is capped at 250 rows per export.').features[0]?.availability?.stage).toBe(
        'RELEASED'
      );
      expect(result('CSV export on iOS is capped at 500 rows per export.').features[0]?.scopeAnchors).toContainEqual(
        expect.objectContaining({ excerpt: cap })
      );
    });

    it('does not give the latest launch a separately quoted cap that applies to a prior current launch', () => {
      const ios = 'On April 2, 2020, Linear officially launched CSV export for iOS.';
      const cap = 'Linear CSV export is capped at 500 rows per export.';
      const android = 'On June 2, 2020, Linear officially launched CSV export for Android.';
      const result = draft([
        { original: ios, extraSnippets: [cap], summary: 'CSV export on Android is capped at 500 rows per export.' },
        { original: android },
      ]);
      expect(result.features).toEqual([]);
    });

    it('uses the applicable current launch to date a separately quoted cap', () => {
      const ios = 'On April 2, 2020, Linear officially launched CSV export for iOS.';
      const android = 'On June 2, 2020, Linear officially launched CSV export for Android.';
      const cap = 'Linear CSV export is capped at 500 rows per export on iOS.';
      const result = draft([
        { original: ios, summary: 'CSV export on iOS is capped at 500 rows per export.' },
        { original: android },
        { original: `On May 2, 2020, ${cap}`, excerpt: cap, scope: true },
      ]);
      expect(result.features[0]?.availability?.stage).toBe('RELEASED');
      expect(result.features[0]?.scopeAnchors?.map(anchor => anchor.excerpt)).toContain(cap);
      expect(result.features[0]?.availability?.historicalAnchors?.map(anchor => anchor.excerpt) ?? []).not.toContain(
        cap
      );
    });

    it.each([
      'Workspace administrators can export up to 500 rows per export.',
      'The maximum for workspace administrators is 500 rows per export.',
      'The limit for workspace administrators is 500 rows per export.',
    ])('requires the quota to apply to the same workspace role as the claim (%s)', quota => {
      const original = release + ' ' + quota;
      const result = (summary: string) => draft([{ original, excerpt: release, summary }]);
      expect(result('Workspace members can export up to 500 rows per export.').features).toEqual([]);
      expect(result('CSV export supports up to 500 rows per export.').features).toEqual([]);
      expect(
        result('Workspace administrators can export up to 500 rows per export.').features[0]?.availability?.stage
      ).toBe('RELEASED');
    });

    it('retains the launch audience when a following sentence states the quota', () => {
      const launch = 'On April 2, 2020, Linear released CSV export, enabling only workspace administrators to use it.';
      const original = launch + ' Each export is capped at 500 rows per export.';
      const result = (summary: string) => draft([{ original, excerpt: launch, summary }]);
      expect(result('Export up to 500 rows per export.').features).toEqual([]);
      expect(
        result('Workspace administrators can export up to 500 rows per export.').features[0]?.availability?.stage
      ).toBe('RELEASED');
    });

    it('combines an attached plan quota with the launch platform and region', () => {
      const launch = 'On April 2, 2020, Linear launched CSV export for iOS in Canada.';
      const original = launch + ' This feature is capped at 500 rows per day on the Business plan.';
      const result = (summary: string) => draft([{ original, excerpt: launch, summary }]);
      expect(result('CSV export is capped at 500 rows per day on the Business plan.').features).toEqual([]);
      expect(
        result('CSV export is capped at 500 rows per day on iOS in Canada on the Business plan.').features[0]
          ?.availability?.stage
      ).toBe('RELEASED');
    });

    it('checks each stated quota against its own audience', () => {
      const admins = 'Workspace administrators can export up to 500 rows per export.';
      const members = 'Workspace members can export up to 100 rows per export.';
      const original = [release, admins, members].join(' ');
      const result = (summary: string) => draft([{ original, excerpt: release, summary }]);
      expect(result(admins + ' ' + members).features[0]?.availability?.stage).toBe('RELEASED');
      expect(result(admins.replace('500', '100') + ' ' + members.replace('100', '500')).features).toEqual([]);
    });

    it.each([
      ['이 기능은 관리자에게 하루에 최대 500행을 허용합니다.', '이 기능은 하루에 최대 500행을 허용합니다.'],
      [
        'Each export by API developers is capped at 500 rows per export.',
        'All users can export up to 500 rows per export.',
      ],
    ])('requires a claim to preserve the audience of the cited quota (%s)', (quota, broad) => {
      const result = (summary: string) => draft([{ original: release + ' ' + quota, excerpt: release, summary }]);
      expect(result(broad).features).toEqual([]);
      expect(result(quota).features[0]?.availability?.stage).toBe('RELEASED');
    });

    it('distinguishes a shared organization quota from a per-project quota', () => {
      const limit = 'Use is capped at 5 exports per organization.';
      const result = (summary: string) =>
        draft([
          { original: beta, summary },
          { original: `${release} ${limit}`, excerpt: release },
        ]);
      expect(result('Run up to 5 exports per project.').features).toEqual([]);
      expect(result('Run up to 5 exports per organization.').features[0]?.availability?.stage).toBe('RELEASED');
    });

    it('requires both the workspace qualifier and the quoted quota period', () => {
      const launch = 'On April 2, 2020, Linear launched CSV export on iOS.';
      const original = launch + ' The monthly limit is 500 rows per workspace.';
      const result = (summary: string) => draft([{ original, excerpt: launch, summary }]);
      expect(result('On iOS, CSV export is limited to 500 rows per workspace per day.').features).toEqual([]);
      expect(
        result('On iOS, CSV export is limited to 500 rows per workspace per month.').features[0]?.availability?.stage
      ).toBe('RELEASED');
    });

    it.each(['hour', 'minute'])('requires evidence for an explicit per-%s allowance without a cap keyword', period => {
      const summary = `CSV export supports 1,000 requests per ${period}.`;
      expect(draft([{ original: release, summary }]).features).toEqual([]);
      const limit = `This feature supports 1,000 requests per ${period}.`;
      expect(
        draft([{ original: release + ' ' + limit, excerpt: release, summary }]).features[0]?.availability?.stage
      ).toBe('RELEASED');
      const other = limit.replace(period, period === 'hour' ? 'minute' : 'hour');
      expect(draft([{ original: release + ' ' + other, excerpt: release, summary }]).features).toEqual([]);
    });

    it.each(['is capped at', 'supports'])(
      'compares a slash-form usage limit using its actual period (%s)',
      predicate => {
        const original = `${release} This feature ${predicate} 500 rows/month.`;
        const result = (summary: string) => draft([{ original, excerpt: release, summary }]);
        expect(result('CSV export supports up to 500 rows/day.').features).toEqual([]);
        expect(result('CSV export supports up to 500 rows/month.').features[0]?.availability?.stage).toBe('RELEASED');
      }
    );

    it('preserves the number of minutes in the usage period', () => {
      const original = `${release} This feature supports up to 100 requests per 15 minutes.`;
      const result = (summary: string) => draft([{ original, excerpt: release, summary }]);
      expect(result('CSV export supports up to 100 requests per 5 minutes.').features).toEqual([]);
      expect(result('CSV export supports 100 requests per 15 minutes.').features[0]?.availability?.stage).toBe(
        'RELEASED'
      );
    });

    it('binds an English quota to the period that introduces its amount', () => {
      const original = `${release} The daily limit varies by plan, and the weekly limit is 100 exports.`;
      const result = (summary: string) => draft([{ original, excerpt: release, summary }]);
      expect(result('The daily limit is 100 exports.').features).toEqual([]);
      expect(result('The weekly limit is 100 exports.').features[0]?.availability?.stage).toBe('RELEASED');
    });

    it('distinguishes abbreviated rate limits while accepting the corresponding full unit', () => {
      const original = `${release} This feature is capped at 500 requests/sec.`;
      const result = (summary: string) => draft([{ original, excerpt: release, summary }]);
      expect(result('CSV export is capped at 500 requests/min.').features).toEqual([]);
      expect(result('CSV export is capped at 500 requests per second.').features[0]?.availability?.stage).toBe(
        'RELEASED'
      );
    });

    it('does not equate a quota with an unknown denominator to a bare quota', () => {
      const original = `${release} This feature is capped at 500 requests per billing cycle.`;
      const result = (summary: string) => draft([{ original, excerpt: release, summary }]);
      expect(result('CSV export is capped at 500 requests.').features).toEqual([]);
      expect(result('CSV export is capped at 500 requests per billing cycle.').features[0]?.availability?.stage).toBe(
        'RELEASED'
      );
    });

    it('distinguishes Korean per-second and per-minute limits', () => {
      const published = 'Linear는 2020년 4월 2일에 CSV export를 정식 출시했습니다.';
      const original = `${published} 이 기능은 분당 최대 500건을 허용합니다.`;
      const result = (summary: string) => draft([{ original, excerpt: published, summary }]);
      expect(result('이 기능은 초당 최대 500건을 허용합니다.').features).toEqual([]);
      expect(result('이 기능은 분당 최대 500건을 허용합니다.').features[0]?.availability?.stage).toBe('RELEASED');
    });

    it('binds each Korean quota to its own interval when both are quoted together', () => {
      const published = 'Linear는 2020년 4월 2일에 CSV export를 정식 출시했습니다.';
      const original = `${published} 이 기능은 분당 최대 500건과 초당 최대 100건을 허용합니다.`;
      const result = (summary: string) => draft([{ original, excerpt: published, summary }]);
      expect(result('이 기능은 초당 최대 500건을 허용합니다.').features).toEqual([]);
      expect(result('이 기능은 분당 최대 500건을 허용합니다.').features[0]?.availability?.stage).toBe('RELEASED');
      expect(result('이 기능은 초당 최대 100건을 허용합니다.').features[0]?.availability?.stage).toBe('RELEASED');
    });

    it('preserves the numeric interval in a Korean quota', () => {
      const published = 'Linear는 2020년 4월 2일에 CSV export를 정식 출시했습니다.';
      const original = `${published} 이 기능은 15분당 최대 100건을 허용합니다.`;
      const result = (summary: string) => draft([{ original, excerpt: published, summary }]);
      expect(result('이 기능은 5분당 최대 100건을 허용합니다.').features).toEqual([]);
      expect(result('이 기능은 15분당 최대 100건을 허용합니다.').features[0]?.availability?.stage).toBe('RELEASED');
    });

    it('does not use an aggregate upload cap as evidence for a per-file allowance', () => {
      const launch = 'On April 2, 2020, Linear launched File uploads.';
      const original = launch + ' This feature is capped at 10 MB total.';
      const result = (summary: string) => draft([{ original, excerpt: launch, summary }], false, 'File uploads');
      expect(result('Uploads are capped at 10 MB per file.').features).toEqual([]);
      expect(result('Uploads are capped at 10 MB total.').features[0]?.availability?.stage).toBe('RELEASED');
    });

    it('checks a proposed paid amount against the quoted price', () => {
      const price = 'Linear CSV export costs $2.';
      const result = (summary: string) => draft([{ original: release, summary }, { original: price }]);
      expect(result('CSV export costs $5.').features).toEqual([]);
      expect(result('CSV export costs $2.00.').features[0]?.availability?.stage).toBe('RELEASED');
    });

    it('does not borrow a price from a different feature of the same product', () => {
      const price = 'Linear charges $2 for audit logs.';
      const result = draft([{ original: release, summary: 'CSV export costs $2.' }, { original: price }]);
      expect(result.features).toEqual([]);
      expect(result.heldFeatures?.[0]?.availability?.stage).toBe('REVIEW_REQUIRED');
    });

    it('requires the quoted billing interval for a proposed price', () => {
      const price = 'Linear CSV export costs $2 per year.';
      const result = (summary: string) => draft([{ original: release, summary }, { original: price }]);
      expect(result('CSV export costs $2 per month.').features).toEqual([]);
      expect(result('CSV export is $5 per month.').features).toEqual([]);
      expect(draft([{ original: release, summary: 'CSV export is available for $99 per month.' }]).features).toEqual(
        []
      );
      expect(result('CSV export costs $2 annually.').features[0]?.availability?.stage).toBe('RELEASED');
      expect(result('CSV export is $2 annually.').features[0]?.availability?.stage).toBe('RELEASED');
    });

    it('requires a release quote to support an exclusive platform claim', () => {
      const summary = 'CSV export is available on iOS only.';
      expect(draft([{ original: iosLaunch, summary }]).features).toEqual([]);
      const onlyIOS = 'On April 2, 2020, Linear CSV export became generally available on iOS only.';
      expect(draft([{ original: onlyIOS, summary }]).features[0]?.availability?.stage).toBe('RELEASED');
      expect(draft([{ original: onlyIOS, summary: 'CSV export works across iOS and Android.' }]).features).toEqual([]);
      expect(draft([{ original: onlyIOS, summary: 'All users can export CSV reports.' }]).features).toEqual([]);
      const androidClaim = 'Android users can export rows to CSV.';
      expect(draft([{ original: onlyIOS, summary: androidClaim }]).features).toEqual([]);
      expect(
        draft([{ original: onlyIOS, summary: 'CSV export is available to Android workspace administrators.' }]).features
      ).toEqual([]);
      const android = 'On April 2, 2020, Linear CSV export became generally available on Android.';
      expect(draft([{ original: android, summary: androidClaim }]).features[0]?.availability?.stage).toBe('RELEASED');
    });

    it('requires audience evidence before adopting an explicit all-users claim', () => {
      const summary = 'All users can export CSV reports.';
      const unqualifiedLaunch = 'On April 2, 2020, Linear launched CSV export.';
      expect(draft([{ original: unqualifiedLaunch, summary }, { original: scheduled }]).features).toEqual([]);
      expect(draft([{ original: release, summary }, { original: scheduled }]).features[0]?.availability?.stage).toBe(
        'RELEASED'
      );
      const enterprise =
        'On April 2, 2020, Linear CSV export is generally available only for customers on the Enterprise plan.';
      const korean = '모든 사용자가 CSV 파일을 내보낼 수 있습니다.';
      expect(draft([{ original: enterprise, summary: korean }]).features).toEqual([]);
      expect(draft([{ original: release, summary: korean }]).features[0]?.availability?.stage).toBe('RELEASED');
    });

    it.each(['Android에서', 'Android에서는'])('checks Korean platform denials against a prior beta (%s)', platform => {
      const launch = 'Linear는 2020년 4월 2일에 CSV export를 정식 출시했습니다.';
      const denial = `이 기능은 ${platform} 사용할 수 없습니다.`;
      const current = { original: launch + ' ' + denial, excerpt: launch };
      expect(draft([current, { original: androidBeta }]).heldFeatures?.[0]?.availability?.stage).toBe('LIMITED_BETA');
      const contradicted = draft([{ ...current, summary: 'CSV export는 Android에서 사용할 수 있습니다.' }]);
      expect(contradicted.features).toEqual([]);
    });

    it('retains a desktop-app beta when the later launch excludes the desktop app', () => {
      const desktopBeta =
        'On March 1, 2020, Linear CSV export entered private beta for invited admins on the desktop app.';
      const launch = 'On April 2, 2020, Linear launched CSV export.';
      const denial = 'This feature is not available on the desktop app.';
      const result = draft([{ original: desktopBeta }, { original: launch + ' ' + denial, excerpt: launch }]);
      expect(result.features).toEqual([]);
      expect(result.heldFeatures?.[0]?.availability?.stage).toBe('LIMITED_BETA');
    });

    it.each([
      [canadaRelease, 'CSV export를 미국에서 사용할 수 있습니다.', 'CSV export를 캐나다에서 사용할 수 있습니다.'],
      [
        'On April 2, 2020, Linear CSV export is generally available only for customers on the Enterprise plan.',
        'CSV export를 Team 플랜에서 사용할 수 있습니다.',
        'CSV export를 Enterprise 플랜에서 사용할 수 있습니다.',
      ],
    ])('checks Korean location and plan assertions against the release quote (%s)', (original, wrong, supported) => {
      expect(draft([{ original, summary: wrong }]).features).toEqual([]);
      expect(draft([{ original, summary: supported }]).features[0]?.availability?.stage).toBe('RELEASED');
    });

    it('uses an ordinal day in the official launch date to resolve a dated hold', () => {
      const original = 'On 2nd April 2020, Linear officially launched CSV export.';
      expect(draft([{ original: beta }, { original }]).features[0]?.availability).toMatchObject({
        stage: 'RELEASED',
        anchor: { excerpt: original },
      });
    });

    it('keeps eligibility conditions tied to the platform named in each official release', () => {
      const ios = 'On April 2, 2020, Linear launched CSV export for iOS in Canada.';
      const android = 'On June 2, 2020, Linear launched CSV export for Android in the United States.';
      const result = (summary: string) => draft([{ original: android, summary }, { original: ios }]);
      expect(result('CSV export is available on Android in Canada.').features).toEqual([]);
      expect(result('CSV export is available on iOS in Canada.').features[0]?.availability?.stage).toBe('RELEASED');
    });

    it('keeps platform and region connected when the same excerpt contains multiple claims', () => {
      const launch = 'On April 2, 2020, Linear launched CSV export for iOS in Canada.';
      const scope = 'It is also available on Android in the United States.';
      const current = (summary: string) => draft([{ original: launch + ' ' + scope, excerpt: launch, summary }]);
      expect(current('CSV export is available on Android in Canada.').features).toEqual([]);
      expect(current('CSV export is available on Android in the United States.').features[0]?.availability?.stage).toBe(
        'RELEASED'
      );
    });

    it('does not drop a plain plan qualifier attached to a launch', () => {
      const prior = 'On March 1, 2020, Linear CSV export entered private beta for invited admins on the Team plan.';
      const condition = (plan: string) => ({
        original: release + ' This feature is available on the ' + plan + ' plan.',
        excerpt: release,
        summary: 'Exports rows to CSV.',
      });
      expect(draft([{ original: prior }, condition('Enterprise')]).features).toEqual([]);
      expect(draft([{ original: prior }, condition('Team')]).features[0]?.scopeAnchors).toEqual([
        expect.objectContaining({ excerpt: condition('Team').original }),
      ]);
    });

    it('only clears a beta when one release scope covers the whole documented cohort', () => {
      const beta = 'On March 1, 2020, Linear CSV export entered private beta on Android in Canada.';
      const first = 'On April 2, 2020, Linear launched CSV export for iOS in Canada.';
      const mismatched = 'It is also available on Android in the United States.';
      const matches = 'It is also available on Android in Canada.';
      const current = (addition: string) =>
        draft([{ original: beta }, { original: first + ' ' + addition, excerpt: first }]);
      expect(current(mismatched).features).toEqual([]);
      expect(current(matches).features[0]?.availability?.stage).toBe('RELEASED');
    });

    it.each(['has graduated', 'graduated'])(
      'allows a scoped graduation when earlier beta scope was unstated (%s)',
      verb => {
        const graduated = `On April 2, 2020, Linear CSV export ${verb} from private beta and is now generally available on iOS.`;
        const result = draft([{ original: beta }, { original: graduated }]);
        expect(result.features[0]?.availability).toMatchObject({ stage: 'RELEASED', anchor: { excerpt: graduated } });
        expect(draft([{ original: androidBeta }, { original: graduated }]).features).toEqual([]);
      }
    );

    it('only applies platform pricing backed by the current price citation for that platform', () => {
      const ios = 'Linear CSV export is free on iOS.';
      const android = 'Linear CSV export is available on Android with an additional fee.';
      const result = (summary: string) =>
        draft([{ original: release, summary }, { original: ios }, { original: android }]);
      expect(result('CSV export is free on Android.').features).toEqual([]);
      expect(result('CSV export is free.').features).toEqual([]);
      expect(result('CSV export is free on iOS.').features[0]?.availability?.stage).toBe('RELEASED');
    });

    it('keeps the stated role when the price applies to workspace administrators', () => {
      const administrators = 'Linear CSV export is free for workspace administrators.';
      const result = (summary: string) => draft([{ original: release, summary }, { original: administrators }]);
      expect(result('CSV export is free.').features).toEqual([]);
      expect(result('CSV export is free for workspace members.').features).toEqual([]);
      expect(result('CSV export is free for workspace administrators.').features[0]?.availability?.stage).toBe(
        'RELEASED'
      );
    });

    it('keeps the launch platform when the next sentence states the price', () => {
      const original = iosLaunch + ' It costs $2 per export.';
      const result = (summary: string) => draft([{ original, excerpt: iosLaunch, summary }]);
      expect(result('CSV export costs $2 per export.').features).toEqual([]);
      expect(result('CSV export costs $2 per export on iOS.').features[0]?.availability?.stage).toBe('RELEASED');
    });

    it('keeps distinct platform prices in semicolon-separated clauses', () => {
      const price = 'Linear CSV export is free on iOS; Linear CSV export costs $2 per export on Android.';
      const result = (summary: string) => draft([{ original: release, summary }, { original: price }]);
      expect(result('CSV export is free on Android.').features).toEqual([]);
      expect(result('CSV export is free on iOS.').features[0]?.availability?.stage).toBe('RELEASED');
      expect(result('CSV export costs $2 per export on Android.').features[0]?.availability?.stage).toBe('RELEASED');
    });

    it.each(['', 'costs '])('binds each amount to its own plan within one price statement (%s)', predicate => {
      const price = `Linear CSV export costs $5 per month on the Business plan and ${predicate}$15 per month on the Enterprise plan.`;
      const result = (summary: string) => draft([{ original: release, summary }, { original: price }]);
      expect(result('CSV export costs $5 per month on the Enterprise plan.').features).toEqual([]);
      expect(result('CSV export costs $15 per month on the Business plan.').features).toEqual([]);
      expect(result('CSV export costs $5 per month on the Business plan.').features[0]?.availability?.stage).toBe(
        'RELEASED'
      );
      expect(result('CSV export costs $15 per month on the Enterprise plan.').features[0]?.availability?.stage).toBe(
        'RELEASED'
      );
      expect(result(price).features[0]?.availability?.stage).toBe('RELEASED');
    });

    it.each([' and ', ', '])('does not borrow prices when the feature changes (%j)', separator => {
      const price = `Linear CSV export costs $5 per month${separator}Linear PDF export costs $8 per month and costs $96 per year.`;
      const result = (summary: string) => draft([{ original: release, summary }, { original: price }]);
      expect(result('CSV export costs $8 per month.').features).toEqual([]);
      expect(result('CSV export costs $96 per year.').features).toEqual([]);
      expect(result('CSV export costs $5 per month.').features[0]?.availability?.stage).toBe('RELEASED');
    });

    it.each([', but Linear', ', and Linear', ' and', ' and the', ', Linear'])(
      'does not borrow a sibling quota in a mixed citation (%j)',
      connector => {
        const quota = `Linear CSV export supports downloading issue rows${connector} PDF export supports up to 500 rows.`;
        const result = (original: string) =>
          draft([{ original: release, summary: 'Export up to 500 rows.' }, { original }]);
        expect(result(quota).features).toEqual([]);
        expect(result('Linear CSV export supports up to 500 rows.').features[0]?.availability?.stage).toBe('RELEASED');
      }
    );

    it('does not use a mixed citation to apply another feature’s price', () => {
      const price = 'Linear CSV export supports downloading issue rows and Linear PDF export costs $8 per month.';
      const summary = 'CSV export costs $8 per month.';
      expect(draft([{ original: release, summary }, { original: price }]).features).toEqual([]);
    });

    it('does not use a mixed citation to confirm another feature’s export format', () => {
      const quote = 'Linear CSV export supports downloading issue rows, but Linear PDF export supports JSON files.';
      const summary = 'Export issue rows as JSON.';
      const result = (original: string) => draft([{ original: release, summary }, { original }]);
      expect(result(quote).features).toEqual([]);
      expect(result('Linear CSV export supports exporting rows as JSON.').features[0]?.availability?.stage).toBe(
        'RELEASED'
      );
    });

    it.each(['CHF 5', '5 €'])('requires evidence for the literal price (%s)', price => {
      const summary = `CSV export costs ${price}.`;
      expect(draft([{ original: release, summary }]).features).toEqual([]);
      expect(
        draft([{ original: release, summary }, { original: `Linear ${summary}` }]).features[0]?.availability?.stage
      ).toBe('RELEASED');
    });

    it('does not equate a capped or starting price to a fixed price', () => {
      for (const modifier of ['up to', 'at least']) {
        const price = `Linear CSV export costs ${modifier} $5 per export.`;
        const result = (summary: string) => draft([{ original: release, summary }, { original: price }]);
        expect(result('CSV export costs $5 per export.').features).toEqual([]);
        expect(result(`CSV export costs ${modifier} $5 per export.`).features[0]?.availability?.stage).toBe('RELEASED');
      }
    });

    it.each([
      'It costs $2.',
      'It costs $5 per workspace.',
      'It is $5 per workspace.',
      'It is free.',
      'It costs extra.',
      'It requires a payment.',
    ])('stores the attached price even when suggested copy is neutral (%s)', condition => {
      const original = release + ' ' + condition;
      const result = draft([{ original, excerpt: release, summary: 'Export rows to CSV.' }]);
      expect(result.features[0]?.availability).toMatchObject({ stage: 'RELEASED', anchor: { excerpt: original } });
      expect(result.features[0]?.anchors).toContainEqual({
        sourceId: 'claim-0',
        excerpt: original,
        productScope: 'TARGET',
      });
    });

    it('allows copy to cite a verified flat price in the attached launch sentence', () => {
      const original = release + ' It is $5 per workspace.';
      const result = draft([{ original, excerpt: release, summary: 'CSV export is $5 per workspace.' }]);
      expect(result.features[0]?.availability?.stage).toBe('RELEASED');
    });

    it.each(['per billing cycle', 'per 100 requests'])('keeps an explicit billing basis (%s)', basis => {
      const price = `Linear CSV export costs $5 ${basis}.`;
      const result = (summary: string) => draft([{ original: release, summary }, { original: price }]);
      expect(result('CSV export costs $5.').features).toEqual([]);
      expect(result(`CSV export costs $5 ${basis}.`).features[0]?.availability?.stage).toBe('RELEASED');
    });

    it('distinguishes monthly and yearly Korean pricing', () => {
      const price = 'Linear CSV export costs 월 5,000원.';
      const result = (summary: string) => draft([{ original: release, summary }, { original: price }]);
      expect(result('CSV export costs 연 5,000원.').features).toEqual([]);
      expect(result('CSV export costs 월 5,000원.').features[0]?.availability?.stage).toBe('RELEASED');
    });

    it('does not equate prices quoted per project and per organization', () => {
      const price = 'Linear CSV export costs $5 per project.';
      const result = (summary: string) => draft([{ original: release, summary }, { original: price }]);
      expect(result('CSV export costs $5 per organization.').features).toEqual([]);
      expect(result('CSV export costs $5 per project.').features[0]?.availability?.stage).toBe('RELEASED');
    });

    it.each(['body', 'title'])(
      'keeps beta-period pricing with earlier evidence when the release date is in the %s',
      dateSource => {
        const then = 'On March 19, 2020, Linear CSV export was free.';
        const now = 'On April 3, 2020, Linear CSV export is free.';
        const current =
          dateSource === 'body'
            ? { original: release }
            : {
                original: 'Linear released CSV export to all customers.',
                title: 'On April 2, 2020, Linear CSV export reached general availability.',
              };
        const result = (summary: string, price: string) =>
          draft([{ ...current, summary }, { original: beta }, { original: price }]);
        expect(result('CSV export is free.', then).features).toEqual([]);
        const neutral = result('Export rows to CSV.', then).features[0];
        expect(neutral?.availability?.historicalAnchors?.map(anchor => anchor.excerpt)).toContain(then);
        expect(neutral?.anchors.map(anchor => anchor.excerpt)).not.toContain(then);
        expect(result('CSV export is free.', now).features[0]?.availability?.stage).toBe('RELEASED');
      }
    );

    it.each([
      ['CSV export: Private beta', 'is free.', false],
      ['March 15, 2020: CSV export update', 'is free.', false],
      ['March 15, 2020: CSV export update', 'is $5.', false],
      ['March 15, 2020: CSV export update', 'is $5.', true],
    ])(
      'keeps an undated price from a former beta page with earlier evidence (%s %s scope %s)',
      (title, offer, scope) => {
        const then = `Linear CSV export ${offer}`;
        const now = `On April 3, 2020, Linear CSV export ${offer}`;
        const betaPage = { original: beta, title, extraSnippets: [then, now] };
        const result = (summary: string, price: string) =>
          draft([{ ...betaPage, summary }, { original: price, sourceIndex: 0, scope }, { original: release }]);
        expect(result(`CSV export ${offer}`, then).features).toEqual([]);
        const neutral = result('Export rows to CSV.', then).features[0];
        expect(neutral?.availability?.historicalAnchors?.map(anchor => anchor.excerpt)).toContain(then);
        expect(neutral?.anchors.map(anchor => anchor.excerpt)).not.toContain(then);
        expect(neutral?.scopeAnchors?.map(anchor => anchor.excerpt)).not.toContain(then);
        expect(result(`CSV export ${offer}`, now).features[0]?.availability?.stage).toBe('RELEASED');
      }
    );

    it('ignores a sibling platform limitation inside a target quote', () => {
      const launch = 'On April 2, 2020, Linear released Activity alerts to all customers.';
      const original =
        'Linear Activity alerts supports sending reminders and the Digest notifications are unsupported on Android.';
      const result = draft(
        [{ original: launch, summary: 'Activity alerts are unsupported on Android.' }, { original }],
        false,
        'Activity alerts'
      );
      expect(result.features).toEqual([]);
    });

    it('does not let a sibling platform condition block a confirmed release', () => {
      const launch = 'On April 2, 2020, Linear released Activity alerts on Android.';
      const beta = 'On March 1, 2020, Linear Activity alerts entered private beta on Android.';
      const quote =
        'Linear Activity alerts supports sending reminders and the Digest notifications are available on iOS.';
      const result = draft(
        [{ original: launch, summary: 'Send reminders.' }, { original: beta }, { original: quote }],
        false,
        'Activity alerts'
      );
      expect(result.features[0]?.availability).toMatchObject({ stage: 'RELEASED', anchor: { excerpt: launch } });
    });

    it.each(['are unsupported on Android', 'remain in private beta'])(
      'keeps a confirmed launch when its sentence also describes another feature (%s)',
      sibling => {
        const launch = `On April 2, 2020, Linear released Activity alerts on Android, and Digest notifications ${sibling}.`;
        const beta = 'On March 1, 2020, Linear Activity alerts entered private beta on Android.';
        const result = draft(
          [{ original: launch, summary: 'Send reminders.' }, { original: beta }],
          false,
          'Activity alerts'
        );
        expect(result.features[0]?.availability).toMatchObject({ stage: 'RELEASED', anchor: { excerpt: launch } });
      }
    );

    it('does not use a dated price from before release when it follows the launch sentence', () => {
      const summary = 'CSV export is $5.';
      const present = (date: string) =>
        draft([
          { original: `${release} On ${date}, Linear CSV export is $5.`, excerpt: release, summary },
          { original: beta },
        ]);
      expect(present('March 19, 2020').features).toEqual([]);
      expect(present('April 3, 2020').features[0]?.availability?.stage).toBe('RELEASED');
    });

    it('does not use an announced future quota as an effective one', () => {
      const result = (condition: string) =>
        draft([
          { original: `${release} ${condition}`, excerpt: release, summary: 'Export up to 500 rows per export.' },
        ]);
      const future = 'On April 3, 2035, Linear CSV export will be capped at 500 rows per export.';
      const current = 'On April 3, 2020, Linear CSV export is capped at 500 rows per export.';
      expect(result(future).features).toEqual([]);
      expect(result(current).features[0]?.availability?.stage).toBe('RELEASED');
    });

    it('does not use a separate future price as current', () => {
      const summary = 'CSV export costs $5.';
      const price = (date: string, predicate: string) => `On ${date}, Linear CSV export ${predicate} $5.`;
      const result = (original: string) => draft([{ original: release, summary }, { original }]);
      expect(result(price('April 3, 2035', 'will cost')).features).toEqual([]);
      expect(result('Linear CSV export will cost $5 starting April 3, 2035.').features).toEqual([]);
      expect(result(price('April 3, 2020', 'costs')).features[0]?.availability?.stage).toBe('RELEASED');
    });

    it.each([
      [false, 'On'],
      [true, 'On'],
      [false, 'Starting'],
    ])('keeps a clipped quota tied to its date (scope %s, %s)', (scope, lead) => {
      const excerpt = 'Linear CSV export is capped at 500 rows per export.';
      const result = (date: string, summary = 'Export up to 500 rows per export.') =>
        draft([
          { original: release, summary },
          { original: `${lead} ${date}, ${excerpt}`, excerpt, scope },
        ]);
      expect(result('April 3, 2035').features).toEqual([]);
      expect(result('March 19, 2020').features).toEqual([]);
      expect(
        result('March 19, 2020', 'Export rows to CSV.').features[0]?.availability?.historicalAnchors
      ).toContainEqual(expect.objectContaining({ excerpt }));
      expect(result('April 3, 2020').features[0]?.availability?.stage).toBe('RELEASED');
    });

    it('keeps a clipped pre-release price with the earlier evidence', () => {
      const excerpt = 'Linear CSV export is $5.';
      const original = `On March 19, 2020, ${excerpt}`;
      const result = (summary: string) =>
        draft([
          { original: release, summary },
          { original, excerpt },
        ]);
      expect(result('CSV export is $5.').features).toEqual([]);
      expect(result('Export rows to CSV.').features[0]?.availability?.historicalAnchors).toContainEqual(
        expect.objectContaining({ excerpt })
      );
    });

    it('retains the platform scope of a clipped quota citation', () => {
      const launch = 'On April 2, 2020, Linear launched CSV export for iOS.';
      const excerpt = 'Linear CSV export is capped at 500 rows per export';
      const result = (summary: string) =>
        draft([
          { original: launch, summary },
          { original: `${excerpt} on iOS.`, excerpt },
        ]);
      expect(result('Export up to 500 rows per export.').features).toEqual([]);
      expect(result('Export up to 500 rows per export on iOS.').features[0]?.availability?.stage).toBe('RELEASED');
    });

    it.each(
      ['before', 'after', 'separate citation'].flatMap(placement =>
        ['starting', 'from'].map(lead => ({ placement, lead }))
      )
    )(
      'does not apply a future invitation requirement to a current release ($placement, $lead)',
      ({ placement, lead }) => {
        const result = (date: string) => {
          const condition = `Linear CSV export requires an invitation ${lead} ${date}.`;
          const original = placement === 'before' ? `${condition} ${release}` : `${release} ${condition}`;
          return draft([
            { original, excerpt: release },
            ...(placement === 'separate citation' ? [{ original: condition, sourceIndex: 0 }] : []),
          ]);
        };
        expect(result('April 3, 2035').features[0]?.availability?.stage).toBe('RELEASED');
        expect(result('April 3, 2020').features).toEqual([]);
      }
    );

    it('keeps a separately dated future invitation condition held when no launch is verified', () => {
      const original = 'Starting April 3, 2035, Linear CSV export requires an invitation.';
      const result = draft([{ original, excerpt: 'Linear CSV export requires an invitation.' }]);
      expect(result.features).toEqual([]);
      expect(result.heldFeatures?.[0]?.availability?.stage).toBe('REVIEW_REQUIRED');
    });

    it('does not use a future platform restriction in the source title to assess the current launch', () => {
      const result = (date: string) =>
        draft([
          { original: androidBeta },
          { original: release, title: `Linear CSV export is not available on Android as of ${date}.` },
        ]);
      expect(result('April 3, 2035').features[0]?.availability?.stage).toBe('RELEASED');
      expect(result('April 3, 2020').features).toEqual([]);
    });

    it('does not use a separate future platform condition as current', () => {
      const launch = 'On April 2, 2020, Linear launched CSV export for iOS.';
      const condition = 'On April 3, 2035, Linear CSV export is available on Android.';
      const result = (summary: string) =>
        draft([
          { original: launch, summary },
          { original: condition, scope: true },
        ]);
      expect(result('Export rows on Android.').features).toEqual([]);
      const supported = result('Export rows on iOS.').features[0];
      expect(supported?.availability?.stage).toBe('RELEASED');
      expect(supported?.scopeAnchors?.map(anchor => anchor.excerpt)).not.toContain(condition);
    });

    it.each(['February 30, 2020', '2020-02-00', '2020-00-10'])(
      'does not confirm or publish an impossible trailing release date (%s)',
      date => {
        expect(
          draft([{ original: `Linear released CSV export on ${date}.` }]).heldFeatures?.[0]?.availability?.stage
        ).toBe('REVIEW_REQUIRED');
        expect(draft([{ original: release, summary: `CSV export was released on ${date}.` }]).features).toEqual([]);
      }
    );

    it('checks that negative platform claims agree with current release evidence', () => {
      const result = draft([
        { original: iosLaunch, summary: 'CSV export is unavailable on iOS.' },
        { original: iosBeta },
      ]);
      expect(result.features).toEqual([]);
      expect(result.heldFeatures?.[0]?.availability?.stage).toBe('REVIEW_REQUIRED');
      const current = 'On April 2, 2020, Linear CSV export became generally available on iOS only.';
      const accurate = 'CSV export does not support Android.';
      expect(
        draft([{ original: current, summary: accurate }, { original: iosBeta }]).features[0]?.availability?.stage
      ).toBe('RELEASED');
    });

    it('uses an inline quota as current evidence for an otherwise confirmed scoped release', () => {
      const original =
        'On April 2, 2020, Linear officially launched CSV export for iOS, with a maximum of 500 rows per export.';
      const proposed = (summary: string) => draft([{ original, summary }, { original: iosBeta }]);
      expect(proposed('Export up to 500 rows per export on iOS.').features[0]?.availability).toMatchObject({
        stage: 'RELEASED',
        anchor: { excerpt: original },
      });
      expect(proposed('CSV export is capped at 500 rows per export.').features).toEqual([]);
      expect(proposed('Export rows to CSV.').features[0]?.availability?.stage).toBe('RELEASED');
      expect(proposed('CSV export has no row limit.').features).toEqual([]);
    });

    it('stores the attached limit from a second release that still applies', () => {
      const ios = 'On June 2, 2020, Linear launched CSV export for iOS.';
      const android = 'On April 2, 2020, Linear launched CSV export for Android.';
      const passage = android + ' This feature is capped at 500 rows per export.';
      const result = draft([
        { original: ios, summary: 'CSV export on Android is capped at 500 rows per export.' },
        { original: passage, excerpt: android },
        { original: scheduled },
      ]);
      expect(result.features[0]?.availability).toMatchObject({ stage: 'RELEASED', anchor: { excerpt: ios } });
      expect(result.features[0]?.anchors).toContainEqual({
        sourceId: 'claim-1',
        excerpt: passage,
        productScope: 'TARGET',
      });
    });

    it('requires evidence that beta pricing or unlimited use still applies after launch', () => {
      const prior = 'On March 1, 2020, Linear CSV export entered private beta at no charge.';
      const capped = 'On March 1, 2020, Linear CSV export entered private beta. Each export is capped at 500 rows.';
      expect(draft([{ original: release, summary: 'CSV export is free.' }, { original: prior }]).features).toEqual([]);
      expect(
        draft([
          { original: release, summary: 'CSV exports are unlimited.' },
          { original: capped, excerpt: capped.split('. ')[0]! + '.' },
        ]).features
      ).toEqual([]);
      const currentFree = 'Linear CSV export is free.';
      expect(
        draft([{ original: release, summary: 'CSV export is free.' }, { original: prior }, { original: currentFree }])
          .features[0]?.availability?.stage
      ).toBe('RELEASED');
      const currentNoLimit = 'Linear CSV export is unlimited.';
      expect(
        draft([{ original: release, summary: 'CSV exports are unlimited.' }, { original: currentNoLimit }]).features[0]
          ?.availability?.stage
      ).toBe('RELEASED');
    });

    it.each(['private beta', 'private beta for invited workspace admins only', 'limited beta', 'closed beta'])(
      'recognizes a release that shares the attributed subject of its historical beta clause (%s)',
      formerBeta => {
        const actual = `Linear CSV export was in ${formerBeta}, but is now generally available to all customers.`;
        const result = draft([{ original: actual }]);
        expect(result.features[0]?.availability).toMatchObject({ stage: 'RELEASED', anchor: { excerpt: actual } });
        const dated = 'On April 2, 2020, ' + actual;
        expect(draft([{ original: beta }, { original: dated }]).features[0]?.availability).toMatchObject({
          stage: 'RELEASED',
          anchor: { excerpt: dated },
          historicalAnchors: [{ excerpt: beta }],
        });
        const sibling =
          'Linear CSV export was in private beta, but PDF export is now generally available to all customers.';
        expect(draft([{ original: sibling }]).features).toEqual([]);
        const current = actual.replace('was in', 'is currently in');
        expect(draft([{ original: current }]).heldFeatures?.[0]?.availability?.stage).toBe('LIMITED_BETA');
      }
    );

    it('never uses an explicit model release claim as a substitute for release evidence', () => {
      const original = 'Linear CSV export lets users select columns.';
      const wrong = draft([{ original, summary: 'CSV export was officially released.' }]);
      expect(wrong.features).toEqual([]);
      expect(wrong.heldFeatures?.[0]?.availability?.stage).toBe('REVIEW_REQUIRED');
      expect(draft([{ original, summary: 'Select columns to export.' }]).features).toHaveLength(1);
    });

    it.each(['PLANNED', 'LIMITED_BETA'] as const)(
      'holds a model-only %s label for review without claiming the quote confirms that stage',
      availabilityHold => {
        for (const original of ['Linear CSV export supports downloads.', release]) {
          const result = draft([{ original, availabilityHold }]);
          expect(result.features).toEqual([]);
          expect(result.heldFeatures?.[0]?.availability).toMatchObject({
            stage: 'REVIEW_REQUIRED',
            anchor: { excerpt: original },
          });
        }
      }
    );

    it('distinguishes a former invite restriction from one attached to the current release', () => {
      const citedRelease = (detail: string) => draft([{ original: release + ' ' + detail, excerpt: release }]);
      const former = citedRelease('It was previously available only to invited workspace admins.');
      expect(former.features[0]?.availability?.stage).toBe('RELEASED');
      const current = citedRelease('It is currently available only to invited workspace admins.');
      expect(current.features).toEqual([]);
      expect(current.heldFeatures?.[0]?.availability?.stage).toBe('REVIEW_REQUIRED');
    });

    it('keeps a directly cited former restriction in release history', () => {
      const earlier = 'Linear CSV export was previously available only to invited workspace admins.';
      const original = release + ' ' + earlier;
      const result = draft([
        { original, excerpt: release },
        { original, excerpt: earlier, sourceIndex: 0 },
      ]);
      expect(result.features[0]?.availability).toMatchObject({
        stage: 'RELEASED',
        historicalAnchors: [{ excerpt: earlier }],
      });
      expect(draft([{ original: earlier }]).features).toEqual([]);
    });

    it.each([
      'Linear CSV export was previously available only to invited workspace administrators in private beta.',
      'Linear CSV export was previously restricted to invited participants of the private beta.',
    ])('keeps explicit beta evidence on hold when a capability quote is also present (%s)', earlier => {
      const ordinary = 'Linear CSV export lets you export issues to CSV.';
      const result = draft([{ original: earlier, summary: 'Export issues as CSV.' }, { original: ordinary }]);
      expect(result.features).toEqual([]);
      expect(result.heldFeatures?.[0]?.availability).toMatchObject({
        stage: 'LIMITED_BETA',
        anchor: { excerpt: earlier },
      });
      const dated = 'On March 15, 2020, ' + earlier;
      expect(
        draft([{ original: dated }, { original: ordinary }, { original: release }]).features[0]?.availability?.stage
      ).toBe('RELEASED');
    });

    it('keeps a launch eligible when a preceding restriction is explicitly former', () => {
      const earlier = 'Access was previously available only to invited workspace admins.';
      const result = draft([{ original: earlier + ' ' + release, excerpt: release }]);
      expect(result.features[0]?.availability?.stage).toBe('RELEASED');
    });

    it('keeps a current restriction that also mentions former access', () => {
      const condition =
        'Access now requires an invitation for CSV export, which was previously available to all customers.';
      const result = draft([{ original: release + ' ' + condition, excerpt: release }]);
      expect(result.features).toEqual([]);
      expect(result.heldFeatures?.[0]?.availability?.stage).toBe('REVIEW_REQUIRED');
    });

    it.each([
      [' and is now available by invitation only', 'REVIEW_REQUIRED'],
      [' and is now in private beta for invited workspace administrators', 'LIMITED_BETA'],
      [' and can now be used by invitation only', 'REVIEW_REQUIRED'],
      ['; it is now in private beta for invited workspace administrators', 'LIMITED_BETA'],
    ])('applies a current restriction after former access in the same sentence (%s)', (current, stage) => {
      const condition = `Linear CSV export was previously available to all customers${current}.`;
      const original = release + ' ' + condition;
      for (const extra of [[], [{ original, excerpt: condition, sourceIndex: 0 }]]) {
        const result = draft([{ original, excerpt: release }, ...extra]);
        expect(result.features).toEqual([]);
        expect(result.heldFeatures?.[0]?.availability?.stage).toBe(stage);
      }
    });

    it('holds a cited withdrawal until a later resumption is documented', () => {
      const withdrawal = 'On May 1, 2020, Linear CSV export is no longer available.';
      const restored = 'On June 1, 2020, Linear officially released CSV export.';
      const result = draft([{ original: release }, { original: withdrawal }]);
      expect(result.features).toEqual([]);
      expect(result.heldFeatures?.[0]?.availability?.anchor.excerpt).toBe(withdrawal);
      expect(draft([{ original: beta }, { original: withdrawal }]).heldFeatures?.[0]?.availability).toMatchObject({
        stage: 'REVIEW_REQUIRED',
        anchor: { excerpt: withdrawal },
      });
      expect(draft([{ original: withdrawal }, { original: restored }]).features[0]?.availability?.stage).toBe(
        'RELEASED'
      );
    });

    it('uses the reported launch month when a later report follows a return to beta', () => {
      const returned = 'On March 15, 2020, Linear CSV export returned to private beta for invited workspace admins.';
      const earlier = 'On April 2, 2020, Linear announced that CSV export became generally available in February 2020.';
      const result = draft([{ original: returned }, { original: earlier }]);
      expect(result.features).toEqual([]);
      expect(result.heldFeatures?.[0]?.availability?.stage).toBe('LIMITED_BETA');
    });

    it('requires direct evidence for an explicit quota even without earlier quotas', () => {
      const result = draft([{ original: release, summary: 'Export up to 999 rows per export.' }]);
      expect(result.features).toEqual([]);
      expect(result.heldFeatures?.[0]?.availability?.stage).toBe('REVIEW_REQUIRED');
    });

    it.each([
      'On April 2, 2020, Linear CSV export became generally available on iOS only.',
      'On April 2, 2020, Linear launched CSV export for iOS.',
    ])('offers a scoped capability without presenting it as generally available (%s)', original => {
      const proposed = (summary: string) => draft([{ original, summary }, { original: scheduled }]);
      expect(proposed('CSV export is now generally available.').features).toEqual([]);
      expect(proposed('Export rows to CSV.').features[0]?.scopeAnchors).toEqual([
        expect.objectContaining({ excerpt: original }),
      ]);
    });

    it('keeps a dated current cap out of beta history even when both use the same source', () => {
      const cap = 'On May 2, 2020, Linear CSV export is capped at 100 rows per export.';
      const result = draft([
        {
          original: [beta, release].join(' '),
          excerpt: release,
          summary: 'Export up to 100 rows per export.',
          extraSnippets: [cap],
        },
      ]);
      expect(result.features[0]?.scopeAnchors?.map(anchor => anchor.excerpt)).toContain(cap);
      expect(result.features[0]?.availability?.historicalAnchors?.map(anchor => anchor.excerpt)).toEqual([beta]);
    });

    it.each(['body', 'title'])(
      'checks a newer directly named external restriction when the official date is in the %s',
      dateSource => {
        const later = 'On May 1, 2020, Linear CSV export returned to private beta.';
        const earlier = 'On March 1, 2020, Linear CSV export entered private beta.';
        const current =
          dateSource === 'body'
            ? { original: release }
            : {
                original: 'Linear released CSV export to all customers.',
                title: 'On April 2, 2020, Linear CSV export reached general availability.',
              };
        const withReport = (original: string) =>
          draft([
            { ...current, summary: 'Export rows to CSV.' },
            { original, external: true, uncited: true },
          ]);
        expect(withReport(later).features).toEqual([]);
        expect(withReport(later).heldFeatures?.[0]?.availability?.anchor.excerpt).toBe(later);
        expect(withReport(earlier).features[0]?.availability?.stage).toBe('RELEASED');
      }
    );

    it('finds the official release after a neutral feature quote in the same passage', () => {
      const neutral = 'Linear CSV export is now available.';
      const summary = 'Download the issue list.';
      const betaAndQuote = `${beta} ${neutral}`;
      const result = draft([{ original: `${betaAndQuote} ${release}`, excerpt: neutral, summary }]);
      expect(result.features[0]?.availability).toMatchObject({
        stage: 'RELEASED',
        anchor: { excerpt: release },
        historicalAnchors: expect.arrayContaining([expect.objectContaining({ excerpt: betaAndQuote })]),
      });
      const separate = draft([{ original: betaAndQuote, excerpt: neutral, summary, extraSnippets: [release] }]);
      expect(separate.features).toEqual([]);
      expect(separate.heldFeatures?.[0]?.availability?.stage).toBe('LIMITED_BETA');
      const repeated = draft([
        { original: betaAndQuote, excerpt: neutral, summary, extraSnippets: [`${neutral} ${release}`] },
      ]);
      expect(repeated.features).toEqual([]);
      expect(repeated.heldFeatures?.[0]?.availability?.stage).toBe('LIMITED_BETA');
    });

    it('holds a beta when a clipped availability quote can come from two different body passages', () => {
      const fragment = 'Linear CSV export is now available';
      const actual = `On April 2, 2020, ${fragment} to all customers.`;
      const summarize = 'Download the issue list.';
      const ambiguous = draft([
        { original: `${beta} ${fragment}.`, excerpt: fragment, summary: summarize, extraSnippets: [actual] },
      ]);
      expect(ambiguous.features).toEqual([]);
      expect(ambiguous.heldFeatures?.[0]?.availability?.stage).toBe('LIMITED_BETA');
      const unique = draft([{ original: `${beta} ${actual}`, excerpt: fragment, summary: summarize }]);
      expect(unique.features[0]?.availability).toMatchObject({ stage: 'RELEASED', anchor: { excerpt: actual } });
    });

    it.each([true, false])('verifies release text near a linked capability quote (%s)', sameSource => {
      const neutral = 'Linear CSV export is now available.';
      const summary = 'Download the issue list.';
      const quotes = sameSource
        ? [{ original: `${beta} ${release} ${neutral}`, excerpt: neutral, summary }]
        : [
            { original: beta, summary },
            { original: `${neutral} ${release}`, excerpt: neutral },
          ];
      expect(draft(quotes).features[0]?.availability).toMatchObject({
        stage: 'RELEASED',
        anchor: { excerpt: release },
      });
    });

    it('uses a verified re-release after an intervening beta in the cited passage', () => {
      const first = 'On March 1, 2020, Linear released CSV export to all customers.';
      const returnToBeta = 'On April 2, 2020, Linear CSV export returned to private beta.';
      const latest = 'On May 2, 2020, Linear released CSV export to all customers.';
      const quotes = (original: string) => draft([{ original, excerpt: first, summary: 'Export rows to CSV.' }]);
      const middle = `${first} ${returnToBeta}`;
      expect(quotes(middle).heldFeatures?.[0]?.availability?.stage).toBe('LIMITED_BETA');
      expect(quotes(`${middle} ${latest}`).features[0]?.availability).toMatchObject({
        stage: 'RELEASED',
        anchor: { excerpt: latest },
        historicalAnchors: expect.arrayContaining([expect.objectContaining({ excerpt: returnToBeta })]),
      });
    });

    it('uses first-person release copy when the cited publisher passage establishes its feature and product', () => {
      const prior = 'On March 1, 2020, Linear CSV export entered private beta.';
      const current = 'On April 2, 2020, we released CSV export to all customers.';
      for (const [excerpt, reportedProducts] of [
        [prior, ['Linear']],
        [current, []],
      ] as const) {
        const result = draft([
          {
            original: `${prior} ${current}`,
            excerpt,
            reportedProducts: [...reportedProducts],
            summary: 'Export rows to CSV.',
          },
        ]);
        expect(result.features[0]?.evidenceType).toBe('INPUT_HOST');
        expect(result.features[0]?.availability).toMatchObject({
          stage: 'RELEASED',
          anchor: { excerpt: current, productScope: 'TARGET' },
          historicalAnchors: expect.arrayContaining([expect.objectContaining({ excerpt: prior })]),
        });
      }
      expect(draft([{ original: prior }, { original: current, external: true }]).features).toEqual([]);
      expect(
        draft([
          { original: prior, extraSnippets: [current] },
          { original: current, sourceIndex: 0, reportedProducts: [] },
        ]).features
      ).toEqual([]);
      expect(
        draft([{ original: `${prior} ${current}`, excerpt: current, reportedProducts: [], external: true }]).features
      ).toEqual([]);
    });

    it('holds a publisher passage when the first-person release is quoted speech', () => {
      const quotation = 'On April 2, 2020, “we released CSV export to all customers.”';
      const original = `${beta} ${quotation}`;
      const result = draft([{ original, excerpt: quotation, reportedProducts: [] }]);
      expect(result.features).toEqual([]);
      expect(result.heldFeatures?.[0]?.availability?.stage).toBe('LIMITED_BETA');
    });

    it.each([
      ['“”', ''],
      ['‘’', ''],
      ['""', ''],
      ["''", ''],
      ['‘’', 'The workspace admins’ notes describe the change. '],
      ["''", "The workspace admins' notes describe the change. "],
      ['‘’', 'The release notes were the workspace admins’. '],
      ["''", "The release notes were the workspace admins'. "],
    ])('keeps first-person speech inside a continuing quotation held (%s %s)', (marks, introduction) => {
      const earlierSpeech = 'Linear CSV export entered private beta on March 15, 2020.';
      const releaseSpeech = 'On April 2, 2020, we released CSV export to all customers.';
      const original = `${marks[0]}${introduction}${earlierSpeech} ${releaseSpeech}${marks[1]}`;
      const result = draft([{ original, excerpt: releaseSpeech, reportedProducts: [] }]);
      expect(result.features).toEqual([]);
    });

    it('recognizes publisher speech after a clearly ended quotation', () => {
      const releaseSpeech = 'On April 2, 2020, we released CSV export to all customers.';
      const original = `‘This feature will save time.’ ${beta} ${releaseSpeech}`;
      expect(
        draft([{ original, excerpt: releaseSpeech, reportedProducts: [] }]).features[0]?.availability
      ).toMatchObject({ stage: 'RELEASED', anchor: { excerpt: releaseSpeech } });
    });

    it.each(['‘’', "''"])('recognizes publisher speech after a closed inline quotation (%s)', marks => {
      const earlier = `Linear CSV export entered ${marks[0]}private beta${marks[1]} on March 15, 2020.`;
      const releaseSpeech = 'On April 2, 2020, we released CSV export to all customers.';
      const result = draft([{ original: `${earlier} ${releaseSpeech}`, excerpt: releaseSpeech, reportedProducts: [] }]);
      expect(result.features[0]?.availability).toMatchObject({
        stage: 'RELEASED',
        anchor: { excerpt: releaseSpeech },
      });
    });

    it.each(['private', 'closed', 'invitation-only', 'invite-only'])(
      'recognizes a dated general release that explicitly follows a named beta stage (%s)',
      priorPhase => {
        const original = `On April 2, 2020, Linear released CSV export to all customers after the ${priorPhase} beta.`;
        const result = draft([{ original: beta }, { original }]);
        expect(result.features[0]?.availability).toMatchObject({ stage: 'RELEASED', anchor: { excerpt: original } });
        const stillRestricted = `${original} CSV export requires an invitation.`;
        expect(draft([{ original: beta }, { original: stillRestricted, excerpt: original }]).features).toEqual([]);
      }
    );

    it('rejects a primary availability citation that contradicts the actual release scope', () => {
      const original = 'On April 2, 2020, Linear CSV export became generally available on iOS only.';
      const other = 'Linear CSV export is available on iOS and Android.';
      const result = draft([
        { original, summary: 'CSV export is available on Android.' },
        { original: iosBeta },
        { original: other },
      ]);
      expect(result.features).toEqual([]);
      expect(result.heldFeatures?.[0]?.anchors).toContainEqual(expect.objectContaining({ excerpt: other }));
    });

    it.each([
      'Linear Scheduled Reports launches on March 1, 2020.',
      'Linear는 2020년 3월 1일 예약 보고서(Scheduled Reports)를 출시할 예정입니다.',
      null,
    ])('uses the verified source name and release excerpt for a translated proposal (%s)', planned => {
      const release = 'On April 2, 2020, Linear officially released Scheduled Reports to all customers.';
      const raw = llmPayload();
      const build = (sourceName: string) =>
        ProductResearchService.buildDraftValidator({
          raw: {
            ...raw,
            features: [
              {
                ...raw.features[0]!,
                name: '예약 보고서',
                sourceName,
                summary: '예약 없이 모든 보고서를 한 번에 발송합니다.',
                anchors: [
                  ...(planned ? [{ sourceId: 'planned', excerpt: planned, productNames: ['Linear'] }] : []),
                  { sourceId: 'release', excerpt: release, productNames: ['Linear'] },
                ],
              },
            ],
          },
          originalUrl: 'https://linear.app/',
          sources: [
            source(),
            ...(planned
              ? [source({ id: 'planned', snippet: planned, url: 'https://linear.app/changelog/scheduled' })]
              : []),
            source({ id: 'release', snippet: release, url: 'https://linear.app/changelog/released' }),
          ],
          categories: [],
          model: 'test',
          promptVersion: 'research-v6',
        });
      expect(build('Scheduled Reports').features[0]).toMatchObject({
        name: 'Scheduled Reports',
        summary: release,
        availability: { stage: 'RELEASED' },
      });
      expect(build('Reports').features).toEqual([]);
    });

    it('does not clear a quoted localized forecast using an unrelated English feature name', () => {
      const forecast = 'Linear는 2020년 3월 1일 예약 보고서를 출시할 예정입니다.';
      const result = draft(
        [{ original: forecast, sourceName: 'PDF export' }, { original: sibling }],
        false,
        '예약 보고서'
      );
      expect(result.features).toEqual([]);
      expect(result.heldFeatures?.[0]).toMatchObject({
        name: '예약 보고서',
        availability: { stage: 'PLANNED', anchor: { excerpt: forecast } },
      });
    });

    it('retains a current feature cap from another snippet and holds a conflicting quota', () => {
      const limit = 'Linear CSV export is capped at 100 rows per export.';
      const current = { original: release, extraSnippets: [limit] };
      const result = draft([{ ...current, summary: 'Export up to 100 rows per export.' }, { original: beta }]);
      expect(result.features[0]?.scopeAnchors).toEqual([expect.objectContaining({ excerpt: limit })]);
      expect(
        draft([{ ...current, summary: 'Export up to 200 rows per export.' }, { original: beta }]).features
      ).toEqual([]);
    });

    it('does not close beta while an attached statement still requires an invitation', () => {
      const restriction = 'Workspace administrators must be invited to use CSV export.';
      const original = release + ' ' + restriction;
      const result = draft([{ original: beta }, { original, excerpt: release }]);
      expect(result.features).toEqual([]);
      expect(result.heldFeatures?.[0]?.anchors).toEqual(
        expect.arrayContaining([expect.objectContaining({ excerpt: original })])
      );
    });

    it.each([
      'CSV export is available on Android.',
      'CSV export is available on iOS and Android.',
      'CSV export is available on all platforms.',
      'CSV export supports Android.',
      'CSV export를 Android에서도 사용할 수 있습니다.',
    ])('keeps unsupported release scope in review (%s)', summary => {
      const original = 'On April 2, 2020, Linear CSV export became generally available on iOS only.';
      const proposed = (summary: string) => draft([{ original, summary }, { original: iosBeta }]);
      expect(proposed(summary).features).toEqual([]);
      expect(proposed(summary).heldFeatures?.[0]?.availability?.stage).toBe('REVIEW_REQUIRED');
      expect(proposed('CSV export is available on iOS.').features[0]?.availability?.stage).toBe('RELEASED');
    });

    it('distinguishes a multiword plan from its final word when reviewing a later release', () => {
      const original =
        'On March 1, 2020, Linear CSV export entered private beta for invited administrators on the Business Plus plan.';
      const same =
        'On April 2, 2020, Linear CSV export is generally available only for customers on the Business Plus plan.';
      const larger = 'On April 2, 2020, Linear CSV export is generally available only for customers on the Plus plan.';
      expect(draft([{ original }, { original: larger }]).features).toEqual([]);
      expect(draft([{ original }, { original: same }]).features[0]?.availability?.stage).toBe('RELEASED');
    });

    it('recognizes explicitly resolved chronology in a separate official source', () => {
      const transitioned = 'Linear CSV export left private beta and became generally available to all customers.';
      const afterAnnouncement = 'Linear officially released CSV export after the announcement.';
      for (const [earlier, current] of [
        [beta, transitioned],
        [scheduled, afterAnnouncement],
      ] as const) {
        const result = draft([{ original: earlier }, { original: current }]);
        expect(result.features[0]?.availability).toMatchObject({ stage: 'RELEASED', anchor: { excerpt: current } });
      }
      for (const returned of [
        'On May 1, 2020, Linear CSV export returned to private beta.',
        'On May 1, 2020, Linear reverted CSV export to private beta.',
        'On May 1, 2020, Linear CSV export remains in private beta for invited workspace admins.',
      ]) {
        expect(draft([{ original: returned }, { original: transitioned }]).features).toEqual([]);
      }
      expect(draft([{ original: beta }, { original: afterAnnouncement }]).features).toEqual([]);
    });

    it('orders an undated graduation by its same-feature release title', () => {
      const original = 'Linear CSV export left private beta and became generally available to all customers.';
      const laterBeta = 'On May 1, 2020, Linear CSV export entered private beta.';
      const withTitle = (date: string, feature = 'CSV export') =>
        draft([
          {
            original,
            title: `On ${date}, Linear ${feature} reached general availability.`,
            summary: 'Export rows to CSV.',
          },
          { original: laterBeta },
        ]);
      const held = withTitle('April 2, 2020');
      expect(held.features).toEqual([]);
      expect(held.heldFeatures?.[0]?.availability).toMatchObject({
        stage: 'LIMITED_BETA',
        anchor: { excerpt: laterBeta },
      });
      expect(withTitle('June 2, 2020').features[0]?.availability?.stage).toBe('RELEASED');
      expect(withTitle('April 2, 2020', 'PDF export').features[0]?.availability?.stage).toBe('RELEASED');
    });

    it('does not date an undated Android launch from the same source’s iOS release title', () => {
      const prior = 'On May 1, 2020, Linear CSV export entered private beta for Android.';
      const original = 'Linear launched CSV export for Android.';
      const result = (platform: string) =>
        draft([
          { original: prior, summary: 'Export rows to CSV.' },
          { original, title: `On June 2, 2020, Linear launched CSV export for ${platform}.` },
        ]);
      expect(result('iOS').features).toEqual([]);
      expect(result('iOS').heldFeatures?.[0]?.availability?.stage).toBe('LIMITED_BETA');
      expect(result('Android').features[0]?.availability?.stage).toBe('RELEASED');
    });

    it.each([false, true])('keeps a newer beta held when an old launch creates competing chronology (%s)', uncited => {
      const laterBeta = 'On May 1, 2020, Linear CSV export entered private beta.';
      const graduation = 'Linear CSV export left private beta and became generally available to all customers.';
      const result = (original: string) =>
        draft([
          { original: beta, summary: 'Export rows to CSV.' },
          { original: release, uncited },
          { original: laterBeta },
          { original },
        ]);
      expect(result(graduation).features).toEqual([]);
      expect(result(graduation).heldFeatures?.[0]?.availability).toMatchObject({
        stage: 'LIMITED_BETA',
        anchor: { excerpt: laterBeta },
      });
      expect(result('On June 2, 2020, ' + graduation).features[0]?.availability?.stage).toBe('RELEASED');
    });

    it('uses the older launch when it appears elsewhere at the cited graduation URL', () => {
      const laterBeta = 'On May 1, 2020, Linear CSV export entered private beta.';
      const graduation = 'Linear CSV export left private beta and became generally available to all customers.';
      const result = (original: string) =>
        draft([
          { original: beta, summary: 'Export rows to CSV.' },
          { original: laterBeta },
          { original, extraSnippets: [release] },
        ]);
      expect(result(graduation).features).toEqual([]);
      expect(result(graduation).heldFeatures?.[0]?.availability?.anchor.excerpt).toBe(laterBeta);
      expect(result('On June 2, 2020, ' + graduation).features[0]?.availability?.stage).toBe('RELEASED');
    });

    it('uses a verified title date to check a release date written in the proposal', () => {
      const original = 'Linear released CSV export to all customers.';
      const title = 'On April 2, 2020, Linear CSV export reached general availability.';
      const summary = 'CSV export was released on April 2, 2020.';
      const result = (copy: string) =>
        draft([
          { original: scheduled, summary: copy },
          { original, title },
        ]);
      expect(result(summary).features[0]).toMatchObject({ summary, availability: { stage: 'RELEASED' } });
      expect(result(summary.replace('April 2', 'April 3')).features).toEqual([]);
    });

    it.each([
      'Each CSV file can contain no more than 500 rows.',
      'The download is limited to 10 MB.',
      'Beta testers are limited to 500 rows per day.',
    ])('retains adjacent invitation requirements and file limits in a beta excerpt (%s)', limit => {
      const original = [beta, 'The program is invitation-only for workspace administrators.', limit].join(' ');
      const result = draft([{ original, excerpt: beta }]);
      expect(result.heldFeatures?.[0]?.availability?.anchor.excerpt).toBe(original);
    });

    it('checks a release against the region named in an adjacent access restriction', () => {
      const forRegion = (region: string) => ({
        original: release + ' Regional access is limited to ' + region + '.',
        excerpt: release,
      });
      expect(draft([{ original: canadaBeta }, forRegion('the United States')]).features).toEqual([]);
      const sameRegion = draft([{ original: canadaBeta }, forRegion('Canada')]);
      expect(sameRegion.features[0]?.availability?.stage).toBe('RELEASED');
      expect(sameRegion.features[0]?.scopeAnchors).toEqual([
        expect.objectContaining({ excerpt: forRegion('Canada').original }),
      ]);
    });

    it('retains source comparisons when a separate proposal supplies the confirmed release', () => {
      const free = 'Linear offers free CSV export on the Business plan.';
      const paid = 'Linear does not offer free CSV export on the Business plan.';
      const quote = (sourceId: string, excerpt: string) => ({ sourceId, excerpt, productNames: ['Linear'] });
      const [releaseAnchor, freeAnchor, paidAnchor] = [
        quote('release', release),
        quote('free', free),
        quote('paid', paid),
      ];
      const raw = llmPayload();
      const proposal = { ...raw.features[0]!, name: 'CSV export', summary: 'Export rows as CSV.' };
      const result = ProductResearchService.buildDraftValidator({
        raw: {
          ...raw,
          features: [
            {
              ...proposal,
              anchors: [freeAnchor],
              sourceComparisons: [{ kind: 'CONFLICT', anchors: [freeAnchor, paidAnchor] }],
            },
            { ...proposal, anchors: [releaseAnchor], sourceComparisons: [] },
          ],
        },
        originalUrl: 'https://linear.app/',
        sources: [
          source(),
          source({ id: 'release', url: 'https://linear.app/changelog/1', snippet: release }),
          source({ id: 'free', url: 'https://linear.app/plans', snippet: free }),
          source({ id: 'paid', url: 'https://linear.app/pricing', snippet: paid }),
        ],
        categories: [],
        model: 'test',
        promptVersion: 'research-v6',
      });
      expect(result.features).toHaveLength(1);
      expect(result.features[0]).toMatchObject({
        availability: { stage: 'RELEASED', anchor: { sourceId: 'release', excerpt: release } },
        sourceComparisons: [
          {
            kind: 'CONFLICT',
            anchors: [
              { sourceId: 'free', excerpt: free },
              { sourceId: 'paid', excerpt: paid },
            ],
          },
        ],
      });
    });

    it.each([
      [false, false],
      [true, false],
      [false, true],
      [true, true],
    ])('uses the proposal that cites the release directly (reverse=%s, sharedSource=%s)', (reverse, sharedSource) => {
      const original = [scheduled, release].join(' ');
      const currentSummary = 'Exports rows to CSV.';
      const quotes = [
        { original, excerpt: scheduled, availabilityHold: 'PLANNED' as const },
        { original, excerpt: release, summary: currentSummary },
      ];
      const ordered = reverse ? quotes.reverse() : quotes;
      const result = draft(
        ordered.map(quote => ({ ...quote, ...(sharedSource ? { sourceIndex: 0 } : {}) })),
        true
      );
      expect(result.heldFeatures).toBeUndefined();
      expect(result.features[0]).toMatchObject({ summary: currentSummary, availability: { stage: 'RELEASED' } });
    });

    it.each([
      'On April 2, 2020, Linear CSV export left private beta and became generally available to all customers.',
      'On April 2, 2020, Linear released CSV export to all customers, ending the private beta.',
      'On April 2, 2020, Linear ended the private beta and released CSV export to all customers.',
      'On April 2, 2020, Linear completed the rollout of CSV export to all customers.',
      'Linear는 2020년 4월 2일에 CSV export를 비공개 베타를 마치고 정식 출시했습니다.',
    ])('recognizes explicit formal releases after beta (%s)', original => {
      expect(draft([{ original: beta }, { original }]).features[0]?.availability).toMatchObject({
        stage: 'RELEASED',
        anchor: { excerpt: original },
      });
    });

    it('keeps a planned invitation-only beta separate from an active beta', () => {
      const original = 'Linear plans an invite-only beta for CSV export.';
      expect(draft([{ original, availabilityHold: 'PLANNED' }]).heldFeatures?.[0]?.availability).toMatchObject({
        stage: 'PLANNED',
        anchor: { excerpt: original },
      });
    });

    it.each([
      ['Currently in private beta for invited workspace administrators only.', 'LIMITED_BETA'],
      ['Currently available for selected enterprise customers only.', 'REVIEW_REQUIRED'],
    ])('preserves availability qualifiers attached to the cited launch (%s)', (qualifier, stage) => {
      const original = [release, qualifier].join(' ');
      const result = draft([{ original, excerpt: release }]);
      expect(result.features).toEqual([]);
      expect(result.heldFeatures?.[0]?.availability).toMatchObject({ stage, anchor: { excerpt: original } });
    });

    it.each([false, true])('uses the latest dated beta and preserves older evidence (%s)', reverse => {
      const canada = `${canadaBeta} Each workspace can export 500 rows a day.`;
      const usaBeta =
        'On April 1, 2020, Linear CSV export entered private beta for invited admins in the United States.';
      const usa = `${usaBeta} Each workspace can export 1000 rows a day.`;
      const records = [
        { original: canada, excerpt: canadaBeta },
        { original: usa, excerpt: usaBeta },
      ];
      const held = draft(reverse ? records.reverse() : records).heldFeatures?.[0];
      expect(held?.availability).toMatchObject({ stage: 'LIMITED_BETA', anchor: { excerpt: usa } });
      expect(held?.anchors).toEqual(expect.arrayContaining([expect.objectContaining({ excerpt: canada })]));
    });

    it.each([
      'Linear CSV export for iOS',
      'Linear CSV export is now generally available on iOS only',
      'Linear CSV export is not available on Android',
    ])('uses the platform scope stated by the official release title (%s)', title => {
      expect(draft([{ original: androidBeta }, { original: release, title }]).features).toEqual([]);
      expect(draft([{ original: iosBeta }, { original: release, title }]).features[0]).toMatchObject({
        availability: { stage: 'RELEASED' },
        scopeAnchors: [expect.objectContaining({ excerpt: title })],
      });
    });

    it.each(['Linear CSV export: Private beta', 'CSV export: Private beta'])(
      'uses the dated beta statement when the source title repeats its stage (%s)',
      title => {
        for (const excerpt of [beta, title]) {
          const result = draft([{ original: beta, title, excerpt }, { original: release }]);
          expect(result.features[0]?.availability, excerpt).toMatchObject({
            stage: 'RELEASED',
            anchor: { excerpt: release },
          });
          expect(result.heldFeatures).toBeUndefined();
        }
      }
    );

    it('keeps a forecast on hold until a source tied to the requested product confirms the release', () => {
      expect(
        draft([{ original: scheduled }, { original: release, external: true }]).heldFeatures?.[0]?.availability
      ).toMatchObject({ stage: 'PLANNED', anchor: { excerpt: scheduled } });
      expect(
        draft([{ original: scheduled, external: true }, { original: release }]).features[0]?.availability
      ).toMatchObject({ stage: 'RELEASED', anchor: { excerpt: release } });
    });

    it('holds an explicit launch reported only by an external source', () => {
      const result = draft([{ original: release, external: true, summary: 'Export rows to CSV.' }]);
      expect(result.features).toEqual([]);
      expect(result.heldFeatures?.[0]?.availability).toMatchObject({
        stage: 'REVIEW_REQUIRED',
        anchor: { excerpt: release },
      });
      const capability = draft([
        { original: 'Linear supports exporting rows to CSV.', external: true, summary: 'Export rows to CSV.' },
      ]);
      expect(capability.features).toHaveLength(1);
      expect(capability.features[0]?.availability).toBeUndefined();
    });

    it.each([{ reportedProducts: ['Linear'] }, { reportedProducts: [] }])(
      'does not use a capability quote to confirm an external launch ($reportedProducts)',
      ({ reportedProducts }) => {
        const android = 'On April 2, 2020, Linear launched CSV export for Android.';
        const result = draft([
          { original: 'Linear supports exporting rows to CSV.', summary: 'Export rows on Android.' },
          { original: android, external: true, reportedProducts },
        ]);
        expect(result.features).toEqual([]);
        expect(result.heldFeatures?.[0]?.availability).toMatchObject({
          stage: 'REVIEW_REQUIRED',
          anchor: { excerpt: android },
        });
      }
    );

    it('keeps a separately reported external launch out of the confirmed platform scope', () => {
      const ios = 'On April 2, 2020, Linear launched CSV export for iOS.';
      const android = 'On June 2, 2020, Linear launched CSV export for Android.';
      const result = (summary: string) =>
        draft([{ original: ios, summary }, { original: android, external: true }, { original: scheduled }]);
      expect(result('Export rows on Android.').features).toEqual([]);
      const feature = result('Export rows on iOS.').features[0];
      expect(feature?.availability).toMatchObject({
        stage: 'RELEASED',
        anchor: { excerpt: ios },
        historicalAnchors: expect.arrayContaining([expect.objectContaining({ excerpt: android })]),
      });
      expect(feature?.anchors).not.toContainEqual(expect.objectContaining({ excerpt: android }));
    });

    it('requires evidence of chronology when the announcement and release have the same date', () => {
      const forecast = 'On April 2, 2020, Linear announced the launch date for CSV export as May 1, 2020.';
      expect(draft([{ original: forecast }, { original: release }]).heldFeatures?.[0]?.availability?.stage).toBe(
        'PLANNED'
      );
      const after = 'On April 2, 2020, Linear released CSV export after the announcement.';
      expect(draft([{ original: forecast }, { original: after }]).features[0]?.availability?.stage).toBe('RELEASED');
    });

    it('keeps the scope of a separate current excerpt from the release source', () => {
      const scope = 'Linear CSV export is available on iOS only.';
      const announcement = { original: release, extraSnippets: [scope] };
      expect(draft([{ original: androidBeta }, announcement]).features).toEqual([]);
      const leadingScope = { original: scope, extraSnippets: [release], excerpt: release };
      expect(draft([{ original: androidBeta }, leadingScope]).features).toEqual([]);
      const excluded = { original: release, extraSnippets: ['Linear CSV export is not available on Android.'] };
      expect(draft([{ original: androidBeta }, excluded]).features).toEqual([]);
      expect(draft([{ original: iosBeta }, announcement]).features[0]).toMatchObject({
        availability: { stage: 'RELEASED' },
        scopeAnchors: [expect.objectContaining({ excerpt: scope })],
      });
      const oldScope = 'On March 5, 2020, Linear CSV export is available on iOS only.';
      expect(
        draft([{ original: androidBeta }, { ...announcement, extraSnippets: [oldScope] }]).features[0]?.availability
          ?.stage
      ).toBe('RELEASED');
      const olderCondition = draft([
        { original: androidBeta },
        { ...announcement, extraSnippets: [oldScope] },
        { original: oldScope, sourceIndex: 1, scope: true },
      ]).features[0];
      expect(olderCondition?.availability?.stage).toBe('RELEASED');
      expect(olderCondition?.availability?.historicalAnchors?.map(anchor => anchor.excerpt)).toContain(oldScope);
      expect(olderCondition?.scopeAnchors?.map(anchor => anchor.excerpt)).not.toContain(oldScope);
    });

    it.each(['before', 'after'])('keeps the Android beta held when the exclusion is %s the release quote', order => {
      const restriction = 'Linear CSV export is not available on Android.';
      const original = order === 'before' ? `${restriction} ${release}` : `${release} ${restriction}`;
      const result = draft([
        { original: androidBeta, summary: 'Export rows to CSV.' },
        { original, excerpt: release },
      ]);
      expect(result.features).toEqual([]);
      expect(result.heldFeatures?.[0]?.availability?.stage).toBe('LIMITED_BETA');
      const old = 'On March 5, 2020, ' + restriction;
      expect(
        draft([{ original: androidBeta }, { original: `${old} ${release}`, excerpt: release }]).features[0]
          ?.availability?.stage
      ).toBe('RELEASED');
    });

    it.each([
      [
        androidBeta,
        'ChromeOS is the sole supported operating system.',
        'Android is the sole supported operating system.',
      ],
      [canadaBeta, 'This rollout is available in Europe.', 'This rollout is available in Canada.'],
    ])('compares restrictions stated in the release passage (%s)', (previous, narrower, compatible) => {
      expect(
        draft([{ original: previous }, { original: release + ' ' + narrower, excerpt: release }]).features
      ).toEqual([]);
      expect(
        draft([{ original: previous }, { original: release + ' ' + compatible, excerpt: release }]).features[0]
          ?.anchors[0]?.excerpt
      ).toContain(compatible);
    });

    it('keeps an earlier usage cap out of the released feature unless current evidence supports it', () => {
      const oldCap = 'Each workspace can export up to 500 rows per day.';
      const older = { original: [beta, oldCap].join(' '), excerpt: beta, summary: 'Export up to 500 rows per day.' };
      expect(draft([older, { original: release }]).heldFeatures?.[0]?.availability?.stage).toBe('REVIEW_REQUIRED');
      const current = draft([older, { original: [release, oldCap].join(' '), excerpt: release }]).features[0];
      expect(current?.anchors[0]?.excerpt).toContain(oldCap);
      expect(current?.summary).toBe(older.summary);
    });

    it('requires current release evidence for an expiry limit first cited in beta', () => {
      const expiry = 'Exports expire after seven days.';
      const summary = 'Exports expire after 7 days.';
      const prior = { original: beta + ' ' + expiry, excerpt: beta, summary };
      expect(draft([prior, { original: release }]).features).toEqual([]);
      const current = draft([prior, { original: release + ' ' + expiry, excerpt: release }]).features[0];
      expect(current?.summary).toBe(summary);
      expect(current?.availability?.stage).toBe('RELEASED');
    });

    it.each([
      'On April 2, 2020, Linear released Search to all customers, but Analytics remains in private beta.',
      'On April 2, 2020, Linear Analytics remains in private beta, but Linear released Search to all customers.',
    ])('attributes a contrasting beta to the explicitly named sibling feature (%s)', original => {
      const prior = 'On March 1, 2020, Linear Search entered private beta for invited admins.';
      expect(draft([{ original: prior }, { original }], false, 'Search').features[0]?.availability?.stage).toBe(
        'RELEASED'
      );
      const sameSubject = original.replace('Analytics', 'Search');
      expect(draft([{ original: prior }, { original: sameSubject }], false, 'Search').features).toEqual([]);
    });

    it('keeps a sibling forecast from overriding a confirmed release in the same sentence', () => {
      const launch = 'On April 2, 2020, Linear released CSV export to all customers';
      const original = launch + ', while PDF export is scheduled for May 1, 2020.';
      const result = draft([{ original: scheduled }, { original, excerpt: launch }]);
      expect(result.features[0]?.availability).toMatchObject({ stage: 'RELEASED', anchor: { excerpt: original } });
    });

    it('uses a complete release statement with an appended capability description', () => {
      const original = 'On April 2, 2020, Linear released CSV export, which lets teams download issue rows.';
      expect(draft([{ original: beta }, { original }]).features[0]?.availability).toMatchObject({
        stage: 'RELEASED',
        anchor: { excerpt: original },
      });
      const restricted = original.replace('lets teams', 'lets only invited teams');
      expect(draft([{ original: beta }, { original: restricted }]).features).toEqual([]);
    });

    it.each([
      'only invited teams',
      'only teams with an invitation',
      'only teams who have an invitation',
      'only the first 25 customers',
      'only 25% of customers',
      'only 25 percent of customers',
      'a subset of customers',
    ])('keeps a restricted rollout held when the qualifier uses the feature verb (%s)', audience => {
      const shared = 'On April 2, 2020, Linear released CSV export, allowing';
      const result = (target: string) =>
        draft([
          { original: beta, summary: 'Export rows to CSV.' },
          { original: shared + ' ' + target + ' to export issue rows.' },
        ]);
      expect(result(audience).features).toEqual([]);
      expect(result('teams').features[0]?.availability?.stage).toBe('RELEASED');
    });

    it('does not resolve a beta when the release serves a different account age cohort', () => {
      const prior = 'On March 1, 2020, Linear CSV export entered private beta for accounts created after January 1.';
      const current =
        'On April 2, 2020, Linear released CSV export, allowing only accounts created before January 1 to use the feature.';
      const result = (original: string) => draft([{ original: prior, summary: 'Export issue rows.' }, { original }]);
      expect(result(current).features).toEqual([]);
      expect(result(current).heldFeatures?.[0]?.availability?.stage).toBe('LIMITED_BETA');
      expect(result(release).features[0]?.availability?.stage).toBe('RELEASED');
    });

    it.each(['100% of customers', '100 percent of customers', '100.0 percent of customers', 'all accounts'])(
      'clears a forecast with a confirmed rollout to %s',
      audience => {
        const current = `On April 2, 2020, Linear released CSV export to ${audience}.`;
        const result = draft([{ original: scheduled }, { original: current }]);
        expect(result.features[0]?.availability).toMatchObject({ stage: 'RELEASED', anchor: { excerpt: current } });
        expect(
          draft([{ original: scheduled }, { original: current.replace(audience, '100 of its customers') }]).features
        ).toEqual([]);
      }
    );

    it.each(['the first 25 organizations', 'the first 25 eligible workspaces', 'teams with an invitation'])(
      'does not select a direct availability claim restricted to %s',
      audience => {
        const original = `Linear CSV export is available to ${audience}.`;
        const result = draft([{ original, summary: 'Export rows to CSV.' }]);
        expect(result.features).toEqual([]);
        expect(result.heldFeatures?.[0]?.availability).toMatchObject({
          stage: 'REVIEW_REQUIRED',
          anchor: { excerpt: original },
        });
      }
    );

    it.each(['1000', '1,000', '1 000'])('does not select access limited to the first %s workspaces', count => {
      const original = `Linear CSV export is now available to the first ${count} workspaces.`;
      const result = draft([{ original, summary: 'Export rows to CSV.' }]);
      expect(result.features).toEqual([]);
      expect(result.heldFeatures?.[0]?.availability).toMatchObject({
        stage: 'REVIEW_REQUIRED',
        anchor: { excerpt: original },
      });
    });

    it.each([
      'Workspace administrators are not eligible.',
      'However, workspace administrators are not eligible.',
      'However, workspace administrators do not have access.',
      'However, workspace administrators are excluded from this rollout.',
      'However, workspace administrators may not use CSV export.',
      'However, workspace administrators may not export CSV.',
      'This feature is available to all customers except workspace administrators.',
      '다만 워크스페이스 관리자는 이 기능을 사용할 수 없습니다.',
      '다만 워크스페이스 관리자에게는 이 기능이 제공되지 않습니다.',
    ])('keeps an earlier beta on hold when the release excludes its named workspace role (%s)', denial => {
      const previous =
        'On March 1, 2020, Linear CSV export entered private beta for invited workspace administrators in Canada.';
      const published = 'On April 2, 2020, Linear released CSV export to all customers in Canada.';
      const current = published + ' ' + denial;
      const result = draft([
        { original: previous, summary: 'Export rows to CSV.' },
        { original: current, excerpt: published },
      ]);
      expect(result.features).toEqual([]);
      expect(result.heldFeatures?.[0]?.availability).toMatchObject({
        stage: 'LIMITED_BETA',
        anchor: { excerpt: previous },
      });
      expect(draft([{ original: previous }, { original: published }]).features[0]?.availability?.stage).toBe(
        'RELEASED'
      );
    });

    it.each([
      'Non-admins cannot access this feature.',
      'Only workspace administrators can export CSV.',
      'Only workspace administrators can use CSV export.',
    ])('keeps a beta for all members held when the release excludes them (%s)', condition => {
      const previous = 'On March 1, 2020, Linear CSV export entered private beta for workspace members.';
      const published = 'On April 2, 2020, Linear released CSV export to all customers.';
      const current = published + ' ' + condition;
      const members = 'Workspace members can use CSV export.';
      const held = draft([
        { original: previous, summary: members },
        { original: current, excerpt: published },
      ]);
      expect(held.features).toEqual([]);
      expect(held.heldFeatures?.[0]?.availability).toMatchObject({ stage: 'LIMITED_BETA' });
      const administrators = 'Workspace administrators can use CSV export.';
      expect(draft([{ original: current, excerpt: published, summary: administrators }]).features[0]).toMatchObject({
        summary: administrators,
        availability: { stage: 'RELEASED' },
      });
    });

    it('preserves exclusive permissions stated with the feature action', () => {
      const previous = 'On March 1, 2020, Linear Report deletion entered private beta for workspace members.';
      const published = 'On April 2, 2020, Linear released Report deletion to all customers.';
      const current = `${published} Only workspace administrators can delete reports.`;
      const member = draft(
        [
          { original: previous, summary: 'Workspace members can use Report deletion.' },
          { original: current, excerpt: published },
        ],
        false,
        'Report deletion'
      );
      expect(member.features).toEqual([]);
      expect(member.heldFeatures?.[0]?.availability?.stage).toBe('LIMITED_BETA');
      const administrator = draft(
        [{ original: current, excerpt: published, summary: 'Workspace administrators can delete reports.' }],
        false,
        'Report deletion'
      );
      expect(administrator.features[0]?.availability?.stage).toBe('RELEASED');
    });

    it.each([
      'Only workspace administrators who have accepted the new terms can delete reports.',
      'Linear Report deletion requires a workspace administrator who has accepted the new terms.',
      'This feature requires moderator permissions.',
      'Moderator permissions are required.',
    ])(
      'keeps an unresolved eligibility clause when the role alone does not define the release audience (%s)',
      condition => {
        const previous = 'On March 1, 2020, Linear Report deletion entered private beta for workspace members.';
        const published = 'On April 2, 2020, Linear released Report deletion to all customers.';
        const result = draft(
          [
            { original: previous, summary: 'Delete reports.' },
            { original: `${published} ${condition}`, excerpt: published },
          ],
          false,
          'Report deletion'
        );
        expect(result.features).toEqual([]);
        expect(result.heldFeatures?.[0]?.availability?.stage).toBe('LIMITED_BETA');
      }
    );

    it('uses a release to all plans to resolve a beta on a named plan', () => {
      const prior = 'On March 1, 2020, Linear CSV export entered private beta on the Team plan.';
      const current = 'On April 2, 2020, Linear released CSV export on all plans.';
      expect(draft([{ original: prior }, { original: current }]).features[0]?.availability).toMatchObject({
        stage: 'RELEASED',
        anchor: { excerpt: current },
      });
      const otherPlan = current.replace('all plans', 'the Pro plan');
      expect(draft([{ original: prior }, { original: otherPlan }]).features).toEqual([]);
    });

    it.each([
      ['on all plans', 'on the Team plan', 'on the Pro plan'],
      ['globally', 'in Canada', 'in France'],
      ['on iOS for all plans', 'on iOS for the Team plan', 'on Android for the Pro plan'],
    ])('supports explicitly scoped copy with a universal release dimension (%s)', (scope, stated, alternative) => {
      const previous = `On March 1, 2020, Linear CSV export entered private beta ${stated}.`;
      const current = `On April 2, 2020, Linear released CSV export ${scope}.`;
      const summary = `CSV export is available ${stated}.`;
      const result = (original: string) => draft([{ original: previous, summary }, { original }]);
      expect(result(current).features[0]).toMatchObject({ summary, availability: { stage: 'RELEASED' } });
      expect(result(current.replace(scope, alternative)).features).toEqual([]);
    });

    it('honors a cited plan exclusion in a separate excerpt of the same official release', () => {
      const current = 'On April 2, 2020, Linear released CSV export on all plans.';
      const exclusion = 'Linear CSV export is not available on the Pro plan.';
      const result = (plan: string) =>
        draft([
          { original: current, extraSnippets: [exclusion], summary: `CSV export is available on the ${plan} plan.` },
          { original: exclusion, sourceIndex: 0, scope: true },
        ]);
      expect(result('Pro').features).toEqual([]);
      expect(result('Team').features[0]?.availability?.stage).toBe('RELEASED');
    });

    it('applies adjacent beta audience restrictions to the feature they name', () => {
      const unrelated = 'Only invited workspace admins can participate in the private beta for PDF export.';
      const related = 'For CSV export, only invited workspace admins can participate in the private beta.';
      const result = (qualifier: string) => draft([{ original: release + ' ' + qualifier, excerpt: release }]);
      expect(result(unrelated).features[0]?.availability).toMatchObject({
        stage: 'RELEASED',
        anchor: { excerpt: release },
      });
      expect(result(related).features).toEqual([]);
      expect(result(related).heldFeatures?.[0]?.availability).toMatchObject({
        stage: 'LIMITED_BETA',
        anchor: { excerpt: release + ' ' + related },
      });
    });

    it.each([', but it is not', '; it is not', '; it is not yet'])(
      'keeps an in-sentence platform exception with a confirmed release (%s)',
      exception => {
        const launch = 'On April 2, 2020, Linear CSV export became generally available on iOS';
        const original = launch + exception + ' available on Android.';
        const result = (summary: string) =>
          draft([
            { original: iosBeta, summary },
            { original, excerpt: launch },
          ]);
        expect(result('CSV export is available on iOS.').features[0]?.availability).toMatchObject({
          stage: 'RELEASED',
          anchor: { excerpt: original },
        });
        expect(result('CSV export is available on Android.').features).toEqual([]);
      }
    );

    it.each(["isn't", 'isn’t'])('keeps a platform denial with a news release (%s)', contraction => {
      const original = `${release} It ${contraction} available on Android.`;
      const result = draft([
        { original: androidBeta, summary: 'CSV export is available on Android.' },
        { original, excerpt: release },
      ]);
      expect(result.features).toEqual([]);
      expect(result.heldFeatures?.[0]?.availability?.stage).toBe('LIMITED_BETA');
    });

    it.each([
      'Linear CSV export is exclusive to beta testers.',
      'Linear CSV export (Beta) lets you select columns.',
      'Linear CSV export remains a beta-only feature.',
      'Linear CSV export is a beta feature open to invited workspace administrators.',
    ])('retains explicit beta markers when the model omits the hold (%s)', original => {
      const result = draft([{ original, summary: 'Export issue rows to CSV.' }]);
      expect(result.features).toEqual([]);
      expect(result.heldFeatures?.[0]?.availability).toMatchObject({
        stage: 'LIMITED_BETA',
        anchor: { excerpt: original },
      });
    });

    it.each(['', ' to all customers'])('retains a regional beta named in contrast to a launch (%s)', audience => {
      const previous = 'On March 1, 2020, Linear CSV export entered private beta in California.';
      const launch = 'On April 2, 2020, Linear launched CSV export' + audience;
      const original = launch + ', but California remains in private beta.';
      const result = draft([{ original: previous }, { original, excerpt: launch }]);
      expect(result.features).toEqual([]);
      expect(result.heldFeatures?.[0]?.availability?.stage).toBe('LIMITED_BETA');
    });

    it('keeps an earlier access qualifier attached to the feature named before the cited launch', () => {
      const original = 'Linear PDF export is in private beta. Only invited administrators can access it. ' + release;
      const result = draft([{ original: scheduled }, { original, excerpt: release }]);
      expect(result.features[0]?.availability).toMatchObject({ stage: 'RELEASED', anchor: { excerpt: release } });
    });

    it.each(['before', 'after'])('keeps a purpose-led invitation requirement %s the cited release', order => {
      const invitation = 'To use this feature, an invitation is required.';
      const original = order === 'before' ? `${invitation} ${release}` : `${release} ${invitation}`;
      const result = draft([{ original: scheduled }, { original, excerpt: release }]);
      expect(result.features).toEqual([]);
      expect(result.heldFeatures?.[0]?.anchors).toEqual(
        expect.arrayContaining([expect.objectContaining({ excerpt: expect.stringContaining(invitation) })])
      );
    });

    it('discloses purpose-led eligibility and usage conditions with a beta', () => {
      const detail =
        'To participate, you must be a workspace administrator in Canada and may export up to 500 rows per day.';
      const original = beta + ' ' + detail;
      const result = draft([{ original, excerpt: beta, availabilityHold: 'LIMITED_BETA' }]);
      expect(result.heldFeatures?.[0]?.availability?.anchor.excerpt).toBe(original);
    });

    it('discloses a plan prerequisite and the quota that follows it with the cited beta', () => {
      const prerequisite = 'Customers must have the Business plan to participate.';
      const quota = 'Each export is capped at 500 rows.';
      const original = [beta, prerequisite, quota].join(' ');
      const result = draft([{ original, excerpt: beta }]);
      expect(result.heldFeatures?.[0]?.availability?.anchor.excerpt).toBe(original);
    });

    it('discloses the workspace seat requirement for a beta', () => {
      const original = beta + ' Workspaces need at least 50 paid seats to join.';
      const result = draft([{ original, excerpt: beta }]);
      expect(result.heldFeatures?.[0]?.availability?.anchor.excerpt).toBe(original);
    });

    it.each(['Enrollment is capped at 50 workspaces.', 'An Enterprise plan is required.'])(
      'retains a beta participation condition and the following quota (%s)',
      prerequisite => {
        const original = beta + ' ' + prerequisite + ' Exports are capped at 500 rows per day.';
        const result = draft([{ original, excerpt: beta }]);
        expect(result.heldFeatures?.[0]?.availability?.anchor.excerpt).toBe(original);
      }
    );

    it('retains an adjacent Korean beta audience and usage cap', () => {
      const initial = 'Linear CSV 내보내기는 비공개 베타입니다.';
      const original =
        initial + ' 초대받은 워크스페이스 관리자만 참여할 수 있습니다. 최대 500행까지 내보낼 수 있습니다.';
      const result = draft([{ original, excerpt: initial }], false, 'CSV 내보내기');
      expect(result.heldFeatures?.[0]?.availability?.anchor.excerpt).toBe(original);
    });

    it.each([
      'On April 2, 2020, Linear CSV export is now live for all customers.',
      'Linear CSV export went live in April 2020.',
      'On April 2, 2020, Linear CSV export was made generally available to all customers.',
    ])('uses a confirmed launch after an earlier forecast (%s)', original => {
      const result = draft([{ original: scheduled }, { original }]);
      expect(result.features[0]?.availability).toMatchObject({ stage: 'RELEASED', anchor: { excerpt: original } });
    });

    it('accepts a confirmed general release that says the beta has ended', () => {
      const original =
        'On April 2, 2020, Linear CSV export is generally available to all customers and is no longer in beta.';
      const result = draft([{ original: scheduled }, { original }]);
      expect(result.features[0]?.availability).toMatchObject({ stage: 'RELEASED', anchor: { excerpt: original } });
    });

    it('uses a release whose object describes the cited feature as new', () => {
      const original = 'On April 2, 2020, Linear released the new CSV export feature to all customers.';
      const result = draft([{ original: scheduled }, { original }]);
      expect(result.features[0]?.availability).toMatchObject({ stage: 'RELEASED', anchor: { excerpt: original } });
    });

    it.each(['Linear released CSV export in 2021.', 'In 2021, Linear released CSV export.'])(
      'uses a later confirmed release dated by year (%s)',
      original => {
        const result = draft([{ original: scheduled }, { original }]);
        expect(result.features[0]?.availability).toMatchObject({ stage: 'RELEASED', anchor: { excerpt: original } });
      }
    );

    it('compares a year-only forecast with a later year-only release', () => {
      const original = 'Linear released CSV export in 2021.';
      const result = draft([{ original: 'Linear announced CSV export for 2020.' }, { original }]);
      expect(result.features[0]?.availability).toMatchObject({ stage: 'RELEASED', anchor: { excerpt: original } });
    });

    it('shows a dated withdrawal after a forecast regardless of the evidence order', () => {
      const withdrawn = 'On July 1, 2020, Linear discontinued CSV export.';
      const quotes = [{ original: scheduled }, { original: withdrawn }];
      for (const order of [quotes, [...quotes].reverse()]) {
        const result = draft(order);
        expect(result.features).toEqual([]);
        expect(result.heldFeatures?.[0]?.availability).toMatchObject({
          stage: 'REVIEW_REQUIRED',
          anchor: { excerpt: withdrawn },
        });
      }
    });

    it('does not mistake search targets in early access for the search feature’s own status', () => {
      const original = 'Linear Release tracker lets teams search early access builds.';
      const result = draft([{ original, summary: 'Search builds.' }], false, 'Release tracker');
      expect(result.features[0]?.availability).toBeUndefined();
      expect(result.features).toHaveLength(1);
    });

    it('uses the same-site changelog for a localized product landing page', () => {
      const result = draft(
        [{ original: beta }, { original: release }],
        false,
        'CSV export',
        'https://linear.app/en-us/home'
      );
      expect(result.features[0]?.availability).toMatchObject({ stage: 'RELEASED', anchor: { excerpt: release } });
    });

    it.each(['https://linear.app/', 'https://linear.app/features/issue-tracking'])(
      'uses the site changelog for a verified feature page (%s)',
      identityUrl => {
        const input = 'https://linear.app/features/issue-tracking';
        const result = draft(
          [
            { original: scheduled, url: input + '/plans' },
            { original: release, url: 'https://linear.app/changelog/csv-export' },
          ],
          false,
          'CSV export',
          input,
          identityUrl
        );
        expect(result.features[0]?.availability).toMatchObject({ stage: 'RELEASED', anchor: { excerpt: release } });
      }
    );

    it('does not confirm a release from a subdomain post when the requested address includes www', () => {
      const report = { original: release, url: 'https://community.linear.app/posts/csv-export' };
      const result = draft([{ original: scheduled }, report], false, 'CSV export', 'https://www.linear.app/');
      expect(result.features).toEqual([]);
      expect(result.heldFeatures?.[0]?.availability?.stage).toBe('PLANNED');
    });

    it.each(['https://community.linear.app', 'https://linear.app:8443', 'http://linear.app'])(
      'requires release proof from the requested publisher origin (%s)',
      origin => {
        const report = { original: release, url: origin + '/posts/csv-export' };
        const result = draft([{ original: scheduled }, report]);
        expect(result.features).toEqual([]);
        expect(result.heldFeatures?.[0]?.availability?.stage).toBe('PLANNED');
        expect(draft([{ original: scheduled }, report, { original: release }]).features[0]?.availability?.stage).toBe(
          'RELEASED'
        );
      }
    );

    it.each([
      'On January 1, 2020, Linear teased CSV export for release in March 2020.',
      'Linear is preparing CSV export for a March 2020 launch.',
      'Linear is considering CSV export for the March 2020 update.',
      'Linear CSV export won’t be available until March 2020.',
      'On January 2, 2020, Linear announced that CSV export would be included on March 1, 2020.',
      'Linear will deliver CSV export on March 1, 2020.',
      'Linear CSV export is earmarked for a March 2020 launch.',
      'On March 1, 2020, Linear CSV export was still under development.',
      'On March 1, 2020, Linear CSV export was still in development.',
      'Linear CSV export launches on 03/01/2025.',
      'Linear announced CSV export for 2020.',
      'Linear CSV export goes live Friday.',
      'Linear CSV export is expected March 1, 2020.',
      'Linear confirmed that CSV export launches soon.',
      'Linear CSV export is available to existing customers starting March 1, 2020.',
      'Linear CSV export is available for existing customers starting next month.',
      'Linear CSV export access opens on March 1, 2020.',
      'Linear CSV export is on our roadmap.',
      'Our target for Linear CSV export is March 1, 2020.',
    ])('keeps a supported announcement on hold when the model omits the stage (%s)', original => {
      expect(draft([{ original }]).heldFeatures?.[0]?.availability?.stage).toBe('PLANNED');
    });

    it.each([
      'Linear announced March 1, 2020 as the launch date for CSV export.',
      'Linear announced CSV export for release in March 2020.',
    ])('keeps the named launch announcement when the model cites only its capability sentence (%s)', announcement => {
      const capability = 'Linear CSV export lets you save issues as CSV.';
      const result = draft([{ original: announcement + ' ' + capability, excerpt: capability }]);
      expect(result.features).toEqual([]);
      expect(result.heldFeatures?.[0]?.availability?.stage).toBe('PLANNED');
    });

    it.each(['Coming May 1, 2020: Linear CSV export.', 'Launching March 1, 2020: Linear CSV export'])(
      'retains a status-first launch forecast from the source title (%s)',
      title => {
        const original = 'Linear CSV export lets you select columns.';
        const result = draft([{ original, title }]);
        expect(result.features).toEqual([]);
        expect(result.heldFeatures?.[0]?.availability).toMatchObject({ stage: 'PLANNED', anchor: { excerpt: title } });
      }
    );

    it.each([
      ['Linear CSV export — Coming on March 1, 2020', 'PLANNED'],
      ['CSV Export — Coming Soon', 'PLANNED'],
      ['Linear CSV export (Beta)', 'LIMITED_BETA'],
    ])('retains a source heading with the lifecycle phase after the named feature (%s)', (title, stage) => {
      const original = 'Linear CSV export lets you export issue rows.';
      const result = draft([{ original, title }]);
      expect(result.features).toEqual([]);
      expect(result.heldFeatures?.[0]?.availability).toMatchObject({ stage, anchor: { excerpt: title } });
    });

    it('keeps a Korean decision to introduce the feature on hold', () => {
      const original = 'Linear는 2020년 3월에 CSV 내보내기를 선보이기로 했습니다.';
      const result = draft([{ original, summary: '이슈를 CSV로 내보냅니다.' }], false, 'CSV 내보내기');
      expect(result.features).toEqual([]);
      expect(result.heldFeatures?.[0]?.availability).toMatchObject({ stage: 'PLANNED', anchor: { excerpt: original } });
    });

    it('keeps a Korean notice of an access start date on hold', () => {
      const original = 'Linear CSV 내보내기는 2020년 3월 1일부터 사용할 수 있습니다.';
      const result = draft([{ original, summary: '이슈를 CSV로 내보냅니다.' }], false, 'CSV 내보내기');
      expect(result.features).toEqual([]);
      expect(result.heldFeatures?.[0]?.availability).toMatchObject({ stage: 'PLANNED', anchor: { excerpt: original } });
    });

    it('recognizes the formal launch of a Korean feature whose name contains beta', () => {
      const forecast = 'Linear는 2020년 3월 1일에 베타 피드백을 출시할 예정입니다.';
      const original = 'Linear는 2020년 4월 2일에 베타 피드백을 모든 고객에게 정식 출시했습니다.';
      const result = draft(
        [{ original: forecast, summary: '피드백을 수집합니다.' }, { original }],
        false,
        '베타 피드백'
      );
      expect(result.features[0]?.availability).toMatchObject({ stage: 'RELEASED', anchor: { excerpt: original } });
    });

    it('keeps an elapsed Korean target date on hold', () => {
      const original = 'Linear CSV 내보내기의 출시 목표일은 2020년 3월 1일입니다.';
      expect(draft([{ original }], false, translated).heldFeatures?.[0]?.availability?.stage).toBe('PLANNED');
    });

    it.each(['The exported CSV is capped at 500 rows.', 'The exported file is limited to 50 MB.'])(
      'includes the beta limit stated for the feature output (%s)',
      limitation => {
        const original = [beta, limitation].join(' ');
        expect(draft([{ original, excerpt: beta }]).heldFeatures?.[0]?.availability?.anchor.excerpt).toBe(original);
      }
    );

    it('keeps Korean beta eligibility and usage limits attached to a clipped citation', () => {
      const excerpt = 'Linear CSV 내보내기는 비공개 베타입니다.';
      const original = [
        excerpt,
        '현재 베타 이용 대상은 초대받은 워크스페이스 관리자입니다.',
        '이용 한도는 주 5회입니다.',
      ].join(' ');
      const held = draft([{ original, excerpt }], false, translated).heldFeatures?.[0];
      expect(held?.availability).toMatchObject({ stage: 'LIMITED_BETA', anchor: { excerpt: original } });
    });

    it('shows a separately extracted beta limit for the same named feature', () => {
      const cap = 'Linear CSV export is capped at 500 rows per day.';
      const earlier = { original: beta, extraSnippets: [cap], summary: 'Export at most 500 rows per day.' };
      expect(draft([earlier]).heldFeatures?.[0]?.anchors).toEqual(
        expect.arrayContaining([expect.objectContaining({ excerpt: cap })])
      );
      expect(draft([earlier, { original: release }]).heldFeatures?.[0]?.availability?.stage).toBe('REVIEW_REQUIRED');
    });

    it('requires the new release to cover the prior platform when the release excludes a platform', () => {
      const original = [release, 'This feature is not available on Android.'].join(' ');
      expect(draft([{ original: androidBeta }, { original, excerpt: release }]).features).toEqual([]);
      expect(draft([{ original: iosBeta }, { original, excerpt: release }]).features[0]?.anchors[0]?.excerpt).toBe(
        original
      );
      expect(
        draft([{ original: release + ' Android users are not eligible until June.', excerpt: release }]).features
      ).toEqual([]);
    });

    it('accepts completed releases expressed in the present-perfect passive', () => {
      const original = 'Linear CSV export has been officially released to all customers since April 2, 2020.';
      expect(draft([{ original: beta }, { original }]).features[0]?.availability?.stage).toBe('RELEASED');
    });

    it('uses explicit previous-beta and current-release wording in the same official passage', () => {
      const earlier = 'Linear CSV export was previously in private beta for invited administrators.';
      const current = 'Linear CSV export is now generally available to all customers.';
      const original = [earlier, current].join(' ');
      const result = draft([
        { original, excerpt: earlier },
        { original: current, sourceIndex: 0 },
      ]);
      expect(result.features[0]?.availability).toMatchObject({ stage: 'RELEASED', anchor: { excerpt: current } });
    });

    it('does not use the report date when an official article describes a past launch', () => {
      const returned = 'On March 15, 2020, Linear CSV export returned to private beta for invited workspace admins.';
      for (const laterReport of [
        'On April 2, 2020, Linear announced that CSV export was released on March 1, 2020.',
        'On April 2, 2020, Linear announced that CSV export became generally available on March 1, 2020.',
      ]) {
        expect(draft([{ original: returned }, { original: laterReport }]).heldFeatures?.[0]?.availability?.stage).toBe(
          'LIMITED_BETA'
        );
      }
      expect(draft([{ original: returned }, { original: release }]).features[0]?.availability?.stage).toBe('RELEASED');
    });

    it.each([
      ['for Android', 'for iOS', 'Export rows to CSV on Android.'],
      ['in Canada', 'in the United States', 'Export rows to CSV in Canada.'],
    ])('keeps a previous formal release in a separate scope (%s)', (earlierScope, newerScope, summary) => {
      const earlier = `On April 2, 2020, Linear launched CSV export ${earlierScope}.`;
      const newer = `On June 2, 2020, Linear launched CSV export ${newerScope}.`;
      const result = draft([
        { original: newer, summary },
        { original: earlier },
        { original: earlier, sourceIndex: 1, scope: true },
      ]);
      expect(result.heldFeatures).toBeUndefined();
      expect(result.features[0]?.anchors.map(anchor => anchor.excerpt)).toEqual([newer, earlier]);
      expect(result.features[0]?.scopeAnchors?.map(anchor => anchor.excerpt)).toEqual(
        expect.arrayContaining([earlier, newer])
      );
      expect(result.features[0]?.availability?.historicalAnchors).toBeUndefined();
    });

    it('keeps a beta on hold when the later release excludes its region or plan', () => {
      for (const [earlier, denied, allowed] of [
        [canadaBeta, 'This feature is not available in Canada.', 'This feature is only available in Canada.'],
        [
          'On March 1, 2020, Linear CSV export entered private beta for invited administrators on the Enterprise plan.',
          'This feature is not available on the Enterprise plan.',
          'This feature is only available on the Enterprise plan.',
        ],
      ] as const) {
        expect(
          draft([{ original: earlier }, { original: [release, denied].join(' '), excerpt: release }]).features
        ).toEqual([]);
        expect(
          draft([{ original: earlier }, { original: [release, allowed].join(' '), excerpt: release }]).features[0]
            ?.availability?.stage
        ).toBe('RELEASED');
      }
    });

    it.each(['US', 'U.S.', 'United States'])('understands geographic restrictions with %s', region => {
      const earlier =
        'On March 1, 2020, Linear CSV export entered private beta for invited admins in the United States.';
      const exclusion = `This feature is not available in the ${region.replace(/\.$/u, '')}.`;
      const scoped = `This rollout is available to ${region} customers.`;
      expect(
        draft([{ original: earlier }, { original: [release, exclusion].join(' '), excerpt: release }]).features
      ).toEqual([]);
      expect(
        draft([{ original: canadaBeta }, { original: [release, scoped].join(' '), excerpt: release }]).features
      ).toEqual([]);
    });

    it.each([
      ['CSV export: Private beta', 'REVIEW_REQUIRED'],
      ['Linear CSV export: Private beta', 'LIMITED_BETA'],
    ])('keeps the audience and limit when the model omits a beta source (%s)', (title, stage) => {
      const original =
        'Available to invited workspace administrators. Each workspace can export up to 500 rows per day.';
      const proposed = draft([
        { original: 'Linear CSV export lets you export rows.', summary: 'Export rows to CSV.' },
        { original, title, uncited: true },
      ]);
      expect(proposed.features).toEqual([]);
      const held = proposed.heldFeatures?.[0];
      expect(held?.availability).toMatchObject({ stage, anchor: { excerpt: original } });
      expect(held?.anchors).toEqual(expect.arrayContaining([expect.objectContaining({ excerpt: title })]));
    });

    it('keeps a same-publisher beta statement for a matching feature under review', () => {
      const original = 'CSV export is in private beta for invited workspace administrators.';
      const proposed = draft([
        { original: 'Linear CSV export lets you select columns.', summary: 'Select columns.' },
        { original, title: 'CSV export', uncited: true },
      ]);
      expect(proposed.features).toEqual([]);
      expect(proposed.heldFeatures?.[0]?.availability).toMatchObject({
        stage: 'REVIEW_REQUIRED',
        anchor: { excerpt: original, productScope: 'UNCONFIRMED' },
      });
    });

    it('shows an unattributed third-party beta quote as requiring review', () => {
      const original = 'CSV export is in private beta for invited workspace administrators.';
      const result = draft([{ original, external: true, summary: 'Export rows to CSV.' }]);
      expect(result.features).toEqual([]);
      expect(result.heldFeatures?.[0]?.availability).toMatchObject({
        stage: 'REVIEW_REQUIRED',
        anchor: { excerpt: original, productScope: 'UNCONFIRMED' },
      });
    });

    it.each([
      [
        'Each workspace can export up to 500 rows per day.',
        'Each workspace can export up to 10,000 rows per day.',
        'CSV export has a 500-row daily cap.',
      ],
      [
        'This feature is only supported on iOS.',
        'This feature is available on iOS and Android.',
        'Export is available on iOS only.',
      ],
      [
        '한 번에 최대 500행을 내보낼 수 있습니다.',
        '한 번에 최대 1,000행을 내보낼 수 있습니다.',
        '한 번에 최대 500행을 내보낼 수 있습니다.',
      ],
      [
        'The exported file is limited to 50 MB.',
        'The exported file is limited to 100 MB.',
        'The exported file is limited to 50MB.',
      ],
    ])('keeps an outdated release summary in review (%s)', (oldCondition, newCondition, summary) => {
      const result = draft([
        { original: [iosBeta, oldCondition].join(' '), excerpt: iosBeta, summary },
        { original: [release, newCondition].join(' '), excerpt: release },
      ]);
      expect(result.features).toEqual([]);
      expect(result.heldFeatures?.[0]?.availability?.stage).toBe('REVIEW_REQUIRED');
    });

    it('does not attach a scope citation for a different feature to a release or a held beta', () => {
      const otherFeature = 'Linear Timeline is available only for customers on the Enterprise plan.';
      const feature = draft([{ original: beta }, { original: release }, { original: otherFeature, scope: true }])
        .features[0];
      expect(feature?.availability?.stage).toBe('RELEASED');
      expect(feature?.anchors.map(anchor => anchor.excerpt)).toEqual([release]);
      expect(feature?.scopeAnchors).toEqual([]);
      const held = draft([{ original: beta }, { original: otherFeature, scope: true }]).heldFeatures?.[0];
      expect(held?.availability?.stage).toBe('LIMITED_BETA');
      expect(held?.scopeAnchors).toEqual([]);
    });

    it('does not show sibling feature scope from the same page as a beta restriction', () => {
      const scope = 'Linear PDF export is available only on the Enterprise plan.';
      const result = draft([
        { original: `${beta} ${scope}`, excerpt: beta },
        { original: scope, sourceIndex: 0, scope: true },
      ]);
      expect(result.heldFeatures?.[0]?.availability).toMatchObject({
        stage: 'LIMITED_BETA',
        anchor: { excerpt: beta },
      });
      expect(result.heldFeatures?.[0]?.scopeAnchors).toEqual([]);
    });

    it('does not apply scope from a different feature with the same name prefix', () => {
      const history = 'Linear CSV export history is available on Android.';
      const scope = { original: history, scope: true };
      const launch = 'On April 2, 2020, Linear released CSV export on iOS.';
      const confirmed = draft([{ original: iosBeta }, { original: launch }, scope]);
      expect(confirmed.features[0]?.availability).toMatchObject({ stage: 'RELEASED', anchor: { excerpt: launch } });
      const unsupported = draft([
        { original: scheduled, summary: 'Available on Android.' },
        { original: release },
        scope,
      ]);
      expect(unsupported.features).toEqual([]);
    });

    it('keeps copy backed by a different feature in review even when the cited launch is valid', () => {
      const pdf = 'Linear PDF export lets you preserve embedded fonts.';
      const result = draft([
        { original: beta, summary: 'Preserve embedded fonts in PDF exports.' },
        { original: release },
        { original: pdf },
      ]);
      expect(result.features).toEqual([]);
      expect(result.heldFeatures?.[0]?.availability?.stage).toBe('REVIEW_REQUIRED');
    });

    it('does not borrow file support from a feature named after the capability', () => {
      const pdf = 'Linear supports PDF exports for the Reports feature.';
      const result = draft([
        { original: beta, summary: 'Export issue rows as PDF.' },
        { original: release },
        { original: pdf },
      ]);
      expect(result.features).toEqual([]);
      expect(result.heldFeatures?.[0]?.availability?.stage).toBe('REVIEW_REQUIRED');
    });

    it.each([
      'Preserve embedded fonts in PDF exports.',
      'Download reports in Apache Parquet format.',
      'Download issue rows as an Excel workbook.',
      'Import issue rows from CSV.',
    ])('does not borrow a different file operation or format from a release citation (%s)', summary => {
      const result = draft([{ original: release, summary }]);
      expect(result.features).toEqual([]);
      expect(result.heldFeatures?.[0]?.availability?.stage).toBe('REVIEW_REQUIRED');
    });

    it.each([
      'no support for Parquet',
      'no Parquet export support',
      'without Parquet exports',
      'Parquet export is unsupported',
    ])('uses supported file format names without treating a denial as support (%s)', denial => {
      const original = `On April 2, 2020, Linear released CSV export with support for CSV and ${denial}.`;
      expect(draft([{ original, summary: 'Export issue rows as CSV or Parquet.' }]).features).toEqual([]);
      expect(
        draft([{ original, summary: 'Export issues as comma-separated values.' }]).features[0]?.availability?.stage
      ).toBe('RELEASED');
    });

    it('does not use import support to override an explicit export denial for the same format', () => {
      const original =
        'On April 2, 2020, Linear released CSV export with support for Parquet imports and no support for Parquet exports.';
      expect(draft([{ original, summary: 'Export issue rows as Parquet.' }]).features).toEqual([]);
      expect(draft([{ original, summary: 'Export issue rows as CSV.' }]).features[0]?.availability?.stage).toBe(
        'RELEASED'
      );
    });

    it('supports each file format only for its cited operation even when the feature name is generic', () => {
      const original =
        'On April 2, 2020, Linear released Spreadsheet transfers to all customers with support for CSV exports and XLSX imports.';
      const result = (summary: string) => draft([{ original, summary }], false, 'Spreadsheet transfers');
      expect(result('Import issue rows from CSV.').features).toEqual([]);
      expect(result('Export issue rows as XLSX.').features).toEqual([]);
      expect(result('Import issue rows from XLSX. Export issue rows as CSV.').features[0]?.availability?.stage).toBe(
        'RELEASED'
      );
    });

    it('requires the file operation and platform to be supported by the same release', () => {
      const ios = 'On April 2, 2020, Linear released Spreadsheet transfers for iOS with support for CSV exports.';
      const android =
        'On June 2, 2020, Linear released Spreadsheet transfers for Android with support for XLSX imports.';
      const result = (summary: string) =>
        draft([{ original: ios, summary }, { original: android }], false, 'Spreadsheet transfers');
      expect(result('Import issue rows from XLSX on iOS.').features).toEqual([]);
      expect(result('Export issue rows as CSV on Android.').features).toEqual([]);
      expect(
        result('Import issue rows from XLSX on Android. Export issue rows as CSV on iOS.').features[0]?.availability
          ?.stage
      ).toBe('RELEASED');
    });

    it('does not mistake a format explicitly excluded by a current source for support', () => {
      const formats = 'Linear CSV export supports CSV and excludes TSV.';
      const result = (summary: string) => draft([{ original: release, summary }, { original: formats }]);
      expect(result('Export issue rows as TSV.').features).toEqual([]);
      expect(result('Export issue rows as CSV.').features[0]?.availability?.stage).toBe('RELEASED');
    });

    it.each(['unavailable', 'disabled'])('keeps a format recorded as %s out of the cited release', state => {
      const excerpt = 'On April 2, 2020, Linear released Data transfer with support for JSON imports';
      const original = `${excerpt}; CSV exports are ${state}.`;
      const result = (summary: string) => draft([{ original, excerpt, summary }], false, 'Data transfer');
      expect(result('Export data as CSV.').features).toEqual([]);
      expect(result('Import data from JSON.').features[0]?.availability?.stage).toBe('RELEASED');
    });

    it.each(['except PDF', 'other than PDF'])(
      'keeps an export format named as an exception outside the release (%s)',
      condition => {
        const excerpt = 'On April 2, 2020, Linear released File export with support for all formats';
        const original = `${excerpt} ${condition}.`;
        const result = draft([{ original, excerpt, summary: 'Export data as PDF.' }], false, 'File export');
        expect(result.features).toEqual([]);
      }
    );

    it.each(['and without ZIP exports', '; ZIP exports are prohibited'])(
      'keeps an explicitly excluded ZIP export out of the release proposal (%s)',
      qualifier => {
        const earlier = 'On March 1, 2020, Linear Spreadsheet transfers entered private beta.';
        const current = `On April 2, 2020, Linear released Spreadsheet transfers to all customers with support for CSV exports ${qualifier}.`;
        const result = (summary: string) =>
          draft([{ original: earlier, summary }, { original: current }], false, 'Spreadsheet transfers');
        expect(result('Export issue rows as ZIP.').features).toEqual([]);
        expect(result('Export issue rows as CSV.').features[0]?.availability?.stage).toBe('RELEASED');
      }
    );

    it('does not treat the absence of an export option as file support', () => {
      const original =
        'On April 2, 2020, Linear released Spreadsheet transfers for iOS with support for CSV exports, without an option to export XLSX.';
      const result = (summary: string) => draft([{ original, summary }], false, 'Spreadsheet transfers');
      expect(result('Export rows as XLSX on iOS.').features).toEqual([]);
      expect(result('Export rows as CSV on iOS.').features[0]?.availability?.stage).toBe('RELEASED');
    });

    it('does not apply one platform’s file-format denial to another platform', () => {
      const ios = 'On April 2, 2020, Linear released Spreadsheet transfers for iOS with support for XLSX exports.';
      const android =
        'On June 2, 2020, Linear released Spreadsheet transfers for Android with support for CSV exports and no support for XLSX exports.';
      const result = (summary: string) =>
        draft([{ original: ios, summary }, { original: android }], false, 'Spreadsheet transfers');
      expect(result('Export issue rows as XLSX on Android.').features).toEqual([]);
      expect(result('Export issue rows as XLSX on iOS.').features[0]?.availability?.stage).toBe('RELEASED');
    });

    it('does not interpret an affirmative format claim after a contrast as a denial', () => {
      const original =
        'On April 2, 2020, Linear released Spreadsheet transfers with support for TSV exports and no support for XLSX exports or CSV exports.';
      const summary = 'Spreadsheet transfers does not support XLSX exports but supports CSV exports.';
      expect(draft([{ original, summary }], false, 'Spreadsheet transfers').features).toEqual([]);
    });

    it('retains different file support scopes stated in a single citation', () => {
      const launch = 'On April 2, 2020, Linear released Spreadsheet transfers for iOS with support for CSV exports.';
      const original = launch + ' This feature is also available on Android with support for XLSX imports.';
      const result = (summary: string) =>
        draft([{ original, excerpt: launch, summary }], false, 'Spreadsheet transfers');
      expect(result('Import issue rows from XLSX on iOS.').features).toEqual([]);
      expect(result('Export issue rows as CSV on Android.').features).toEqual([]);
      expect(
        result('Import issue rows from XLSX on Android. Export issue rows as CSV on iOS.').features[0]?.availability
          ?.stage
      ).toBe('RELEASED');
    });

    it.each([
      'for iOS with support for CSV exports, and for Android with support for XLSX imports',
      'with support for CSV exports on iOS and XLSX imports on Android',
    ])('supports only the platform named in each coordinated file claim (%s)', scope => {
      const original = `On April 2, 2020, Linear released Spreadsheet transfers ${scope}.`;
      const result = (summary: string) => draft([{ original, summary }], false, 'Spreadsheet transfers');
      expect(result('Export issue rows as CSV on Android.').features).toEqual([]);
      expect(result('Import issue rows from XLSX on iOS.').features).toEqual([]);
      expect(result('Export issue rows as CSV on iOS.').features[0]?.availability?.stage).toBe('RELEASED');
    });

    it('applies a trailing denial to each coordinated file format', () => {
      const original =
        'On April 2, 2020, Linear released Data transfer with support for JSON imports; CSV exports and XLSX imports are unsupported.';
      const result = (summary: string) => draft([{ original, summary }], false, 'Data transfer');
      expect(result('Export CSV files.').features).toEqual([]);
      expect(result('Import JSON files.').features[0]?.availability?.stage).toBe('RELEASED');
    });

    it('applies a leading denial to each coordinated file format within its platform', () => {
      const launch = 'On April 2, 2020, Linear released Spreadsheet transfers.';
      const original = launch + ' This feature does not support XLSX exports on iOS or CSV exports on Android.';
      const summary = 'Export issue rows as CSV on Android.';
      expect(draft([{ original, excerpt: launch, summary }], false, 'Spreadsheet transfers').features).toEqual([]);
    });

    it('keeps an affirmative and a denied file claim in different scopes within one sentence', () => {
      const launch = 'On April 2, 2020, Linear released Spreadsheet transfers.';
      const original =
        launch + ' This feature supports XLSX exports on iOS and does not support CSV exports on Android.';
      const result = (summary: string) =>
        draft([{ original, excerpt: launch, summary }], false, 'Spreadsheet transfers');
      expect(result('Export issue rows as XLSX on Android.').features).toEqual([]);
      expect(result('Export issue rows as XLSX on iOS.').features[0]?.availability?.stage).toBe('RELEASED');
    });

    it('rejects a regional file claim that overlaps a country-specific denial', () => {
      const launch = 'On April 2, 2020, Linear released Spreadsheet transfers.';
      const original =
        launch +
        ' This feature supports CSV exports in North America. This feature does not support CSV exports in Canada.';
      const result = (summary: string) =>
        draft([{ original, excerpt: launch, summary }], false, 'Spreadsheet transfers');
      expect(result('Export issue rows as CSV in North America.').features).toEqual([]);
      expect(result('Export issue rows as CSV in the United States.').features[0]?.availability?.stage).toBe(
        'RELEASED'
      );
    });

    it('keeps a denial in an attached statement within its own platform', () => {
      const launch = 'On April 2, 2020, Linear released Spreadsheet transfers for iOS with support for XLSX exports.';
      const original = launch + ' This feature is available on Android without XLSX exports.';
      const result = (summary: string) =>
        draft([{ original, excerpt: launch, summary }], false, 'Spreadsheet transfers');
      expect(result('Export issue rows as XLSX on Android.').features).toEqual([]);
      expect(result('Export issue rows as XLSX on iOS.').features[0]?.availability?.stage).toBe('RELEASED');
    });

    it('keeps a different feature’s beta separate from the official launch', () => {
      const pdfBeta = 'On March 1, 2020, Linear PDF export entered private beta.';
      const quotes = [{ original: pdfBeta }, { original: release }];
      const mixed = draft(quotes);
      expect(mixed.features).toEqual([]);
      expect(mixed.heldFeatures?.[0]?.availability?.stage).toBe('REVIEW_REQUIRED');
      const renamed = draft([{ ...quotes[0]!, sourceName: 'CSV export' }, quotes[1]!], false, 'PDF export');
      expect(renamed.features).toEqual([]);
      expect(renamed.heldFeatures?.[0]).toMatchObject({ name: 'PDF export', availability: { stage: 'LIMITED_BETA' } });
    });

    it('reads attributable holds in the source of an unrelated citation', () => {
      const pdfBeta = 'On March 1, 2020, Linear PDF export entered private beta.';
      const newerBeta = 'On May 1, 2020, Linear CSV export returned to private beta for invited workspace admins.';
      const result = draft([{ original: release }, { original: pdfBeta + ' ' + newerBeta, excerpt: pdfBeta }], true);
      expect(result.features).toEqual([]);
      expect(result.heldFeatures?.[0]?.availability).toMatchObject({
        stage: 'LIMITED_BETA',
        anchor: { excerpt: newerBeta },
      });
    });

    it('keeps a named launch forecast in the title when only its capability is cited', () => {
      const original = 'Linear CSV export lets you export issue rows.';
      const title = 'Linear CSV export: Launching March 1, 2020';
      const result = draft([{ original, title }]);
      expect(result.features).toEqual([]);
      expect(result.heldFeatures?.[0]?.availability).toMatchObject({ stage: 'PLANNED', anchor: { excerpt: title } });
    });

    it('keeps dated announcements and development plans out of selectable features', () => {
      for (const original of [
        scheduled,
        announcement,
        upcoming,
        'CSV export is coming to Linear in March 2020.',
        'Linear는 CSV export를 2020년 3월 1일부터 제공할 것입니다.',
        'Linear is targeting March 1, 2020 for CSV export.',
        'Coming next month: Linear CSV export.',
        'Linear CSV export goes live in April 2020.',
        'Linear will add CSV export next month.',
        'Linear는 다음 달부터 CSV export를 지원합니다.',
        'Linear는 다음 달 CSV export를 선보입니다.',
        'Linear는 다음 달부터 CSV export를 도입합니다.',
        development,
        planned,
        koreanDevelopment,
        rollout,
        'Linear launches CSV export on March 1, 2020.',
        'On March 1, 2020, Linear launches CSV export.',
        'Linear CSV export will be offered on March 1, 2020.',
        'Linear CSV export is available starting March 1, 2020.',
        'Linear CSV export is generally available on March 1, 2030.',
        'Linear CSV export is available from April 2020.',
        'Linear announced CSV export for March 2020.',
        'Linear CSV export is available from March 1.',
        'Linear CSV export is available on March 1.',
        'Linear의 CSV export는 3월 1일 출시됩니다.',
        'Linear CSV export is available as of January 1, 2099.',
        'On April 2, 2099, Linear released CSV export.',
        'Linear CSV export is slated to launch on March 1, 2020.',
        'Linear CSV export is slated for March 2020.',
        'Linear’s roadmap lists a March 2020 launch window for CSV export.',
        'Linear의 제품 로드맵에는 CSV export의 2020년 3월 정식 출시가 잡혀 있습니다.',
        'Linear CSV export arrives on March 1, 2020.',
        'Linear CSV export will arrive on March 1, 2020.',
        'Linear CSV export goes live in March.',
        'Linear projected a March 2020 release for CSV export.',
        'Linear lists CSV export on its March 2020 roadmap.',
        'Linear plans a March 1, 2020 launch for CSV export.',
        'Linear expects CSV export in March 2020.',
        'On January 1, 2020, Linear announced the general availability of CSV export on April 2, 2020.',
        'On January 1, 2020, Linear announced the general availability of CSV export in April 2020.',
        'On January 1, 2020, Linear announced the general availability of CSV export on April 2, 2099.',
        'On January 1, 2020, Linear announced that CSV export is generally available as of March 1, 2020.',
        'On January 1, 2020, Linear announced that CSV export is generally available as of March 1, 2099.',
        'Linear CSV export is penciled in for the April 2020 launch.',
        'Linear의 CSV export는 2020년 상반기 출시를 목표로 합니다.',
        'Linear is launching CSV export next week.',
        'Linear announced that CSV export would reach general availability on March 1, 2020.',
        'Linear is planning a March 1, 2020 launch for CSV export.',
        'Linear is planning to add CSV export next month.',
        'Next up: Linear CSV export.',
        'Linear CSV export is coming.',
        'Linear CSV export는 출시를 앞두고 있습니다.',
        'Linear may release CSV export on March 1, 2020.',
        'Linear CSV export has been postponed indefinitely.',
        'Linear CSV export is currently being prepared for a future release.',
        'Linear는 CSV export를 2020년 3월 1일부터 선보일 예정입니다.',
        'Linear targets March 2020 for the release of CSV export.',
        'Linear is launching CSV export on March 1, 2020.',
        'Linear is rolling out CSV export on March 1, 2020.',
        'Linear expects to launch CSV export in April 2027.',
        'Linear has scheduled CSV export for March 1, 2020.',
        'Linear는 CSV export의 출시일을 2020년 3월 1일로 확정했습니다.',
        'Linear confirms CSV export is coming March 1, 2020.',
        'Linear CSV export was announced for release on Mar. 1, 2020.',
        'Linear CSV export launches on March 1.',
        'Linear CSV export to launch March 1, 2020.',
        'The launch date for Linear CSV export is March 1, 2020.',
        'Linear CSV export release date: March 1, 2020.',
        'Linear CSV export will be rolled out on March 1, 2020.',
        'On Jan 2, 2099, Linear released CSV export to all customers.',
        'The expected release date for Linear CSV export is March 1, 2020.',
        'Linear CSV export has a release date of March 1, 2020.',
        'Linear CSV export debuts March 1, 2020.',
        'Coming May 1, 2020: Linear CSV export.',
        'Linear CSV export launches on 2020/03/01.',
        'Linear CSV export launches in Q1 2020.',
        "Linear's launch of CSV export is set for March 1, 2020.",
        'Linear launches CSV export on 1 March.',
        'Linear CSV export availability begins March 1, 2020.',
        'Linear CSV export is due on March 1, 2020.',
        'Linear CSV export will be accessible on March 1, 2020.',
        koreanSchedule,
        futureBeta,
        conditional,
      ]) {
        const result = draft([{ original }]);
        expect(result.features).toEqual([]);
        expect(result.heldFeatures?.[0]?.availability).toMatchObject({
          stage: 'PLANNED',
          anchor: { excerpt: original },
        });
      }
    });

    it('compares release dates, feature subjects, and offering scope', () => {
      const cSharpBeta = 'On March 1, 2020, Linear C# support entered private beta for invited workspace admins.';
      const cppRelease = 'On April 2, 2020, Linear released C++ support to all customers.';
      const differentFeatureProof = draft([{ original: cSharpBeta }, { original: cppRelease }], false, 'C# support');
      expect(differentFeatureProof.features).toEqual([]);
      expect(differentFeatureProof.heldFeatures?.[0]?.availability?.anchor.excerpt).toBe(cSharpBeta);
      const androidLaunch = 'On April 2, 2020, Linear launched CSV export for Android.';
      expect(draft([{ original: iosLaunch }]).features[0]?.availability?.stage).toBe('RELEASED');
      expect(draft([{ original: androidBeta }, { original: androidLaunch }]).features[0]?.availability?.stage).toBe(
        'RELEASED'
      );
      expect(
        draft([{ original: androidBeta }, { original: iosLaunch }]).heldFeatures?.[0]?.availability?.anchor.excerpt
      ).toBe(androidBeta);
      const multiPlatformBeta = 'On March 1, 2020, Linear CSV export entered private beta for iOS and Android.';
      const platformsLaunch = 'Linear launched CSV export for iOS and Android on April 2, 2020.';
      const androidTrailingDate = 'Linear launched CSV export for Android on April 2, 2020.';
      expect(draft([{ original: multiPlatformBeta }, { original: iosLaunch }]).features).toEqual([]);
      expect(
        draft([{ original: multiPlatformBeta }, { original: platformsLaunch }]).features[0]?.availability?.stage
      ).toBe('RELEASED');
      expect(
        draft([{ original: androidBeta }, { original: androidTrailingDate }]).features[0]?.availability?.stage
      ).toBe('RELEASED');
      const planRelease =
        'On April 2, 2020, Linear CSV export is generally available only for customers on the Enterprise plan.';
      expect(draft([{ original: planRelease }]).features[0]?.availability?.stage).toBe('RELEASED');
      expect(draft([{ original: beta }, { original: planRelease }]).features).toEqual([]);
      expect(draft([{ original: canadaBeta }, { original: canadaRelease }]).features[0]?.availability?.stage).toBe(
        'RELEASED'
      );
      expect(draft([{ original: canadaBeta }, { original: usRelease }]).features).toEqual([]);
      const betaTools = 'Linear officially released the release labels feature with support for beta releases.';
      expect(draft([{ original: betaTools }], false, 'release labels').features[0]?.availability?.stage).toBe(
        'RELEASED'
      );
      const releaseDateTracking = draft(
        [{ original: 'Linear lets teams track release dates.' }],
        false,
        'Release date tracking'
      );
      expect(releaseDateTracking.features).toHaveLength(1);
      const repeatedPreposition = 'On March 1, 2020, Linear CSV export entered private beta on Android and on iOS.';
      expect(draft([{ original: repeatedPreposition }, { original: androidLaunch }]).features).toEqual([]);
      const androidBetaScope = 'Beta participants can access it on Android as well.';
      const contextualPlatforms = [iosBeta, androidBetaScope].join(' ');
      expect(
        draft([{ original: contextualPlatforms, excerpt: iosBeta }, { original: iosLaunch }]).heldFeatures?.[0]
          ?.availability?.anchor.excerpt
      ).toBe(contextualPlatforms);
      const betaMonth = 'Linear CSV export entered private beta in May 2020 for invited workspace administrators.';
      const universalJune = 'On June 1, 2020, Linear made CSV export available to all customers.';
      expect(draft([{ original: betaMonth }, { original: universalJune }]).features[0]?.availability?.stage).toBe(
        'RELEASED'
      );
      const releaseToAllCustomers = 'Linear released CSV export on June 1, 2020 to all customers.';
      expect(
        draft([{ original: betaMonth }, { original: releaseToAllCustomers }]).features[0]?.availability?.stage
      ).toBe('RELEASED');
      for (const passiveRelease of [
        'On June 1, 2020, CSV export was officially released by Linear.',
        'As of June 1, 2020, CSV export has been officially released by Linear.',
      ]) {
        expect(draft([{ original: betaMonth }, { original: passiveRelease }]).features[0]?.availability?.stage).toBe(
          'RELEASED'
        );
      }
      const partialLaunch = 'On June 1, 2020, Linear launched CSV export.';
      const initialCohort = 'It is available to the first 50 workspaces.';
      expect(
        draft([{ original: betaMonth }, { original: `${partialLaunch} ${initialCohort}`, excerpt: partialLaunch }])
          .features
      ).toEqual([]);
    });

    it.each([
      'On March 1, 2020, Linear CSV export will enter private beta for Android.',
      'Linear CSV export enters private beta for Android on March 1, 2020.',
    ])('reviews a future beta as planned and keeps its audience in history (%s)', original => {
      const forecast = { original, availabilityHold: 'PLANNED' as const };
      expect(draft([forecast]).heldFeatures?.[0]?.availability).toMatchObject({
        stage: 'PLANNED',
        anchor: { excerpt: original },
      });
      expect(draft([forecast, { original: iosLaunch }]).features[0]?.availability?.stage).toBe('RELEASED');
    });

    it.each([
      'Linear CSV export is in private beta',
      'Linear CSV export is available in private beta',
      'Linear CSV export is available as a private beta',
      'Linear CSV export entered private beta',
      'Linear CSV export launched in private beta',
      'Linear launched CSV export in private beta',
    ])('retains the scope of an active beta that also announces general availability (%s)', betaStatement => {
      const original = `On March 1, 2020, ${betaStatement} for Android, with general availability planned for June 1, 2020.`;
      const result = draft([{ original }, { original: iosLaunch }]);
      expect(result.features).toEqual([]);
      expect(result.heldFeatures?.[0]?.availability).toMatchObject({
        stage: 'LIMITED_BETA',
        anchor: { excerpt: original },
      });
    });

    it('keeps future launch scope separate from the active beta scope', () => {
      const original =
        'On March 1, 2020, Linear CSV export entered private beta for Android, with general availability planned for iOS in June 2020.';
      const androidRelease = 'On April 2, 2020, Linear launched CSV export for Android.';
      expect(draft([{ original }, { original: androidRelease }]).features[0]?.availability).toMatchObject({
        stage: 'RELEASED',
        historicalAnchors: [{ excerpt: original }],
      });

      const multiPlatform = original.replace('for Android,', 'for Android and on iOS,');
      const partialRelease = draft([{ original: multiPlatform }, { original: androidRelease }]);
      expect(partialRelease.features).toEqual([]);
      expect(partialRelease.heldFeatures?.[0]?.availability).toMatchObject({
        stage: 'LIMITED_BETA',
        anchor: { excerpt: multiPlatform },
      });
    });

    it('keeps an adjacent forecast outside the beta scope', () => {
      const original = androidBeta + ' It will reach general availability for iOS in June 2020.';
      const released = 'On July 2, 2020, Linear launched CSV export for Android.';
      const result = draft([{ original, excerpt: androidBeta }, { original: released }]);
      expect(result.features[0]?.availability).toMatchObject({
        stage: 'RELEASED',
        historicalAnchors: expect.arrayContaining([expect.objectContaining({ excerpt: original })]),
      });
    });

    it.each(['Linear CSV export', 'it'])(
      'keeps current beta scope when the same excerpt forecasts first (%s)',
      subject => {
        const original = `On March 1, 2020, Linear plans to launch CSV export in June, but ${subject} is currently in private beta for Android.`;
        const partialRelease = draft([{ original }, { original: iosLaunch }]);
        expect(partialRelease.features).toEqual([]);
        expect(partialRelease.heldFeatures?.[0]?.availability).toMatchObject({
          stage: 'LIMITED_BETA',
          anchor: { excerpt: original },
        });
        const released = 'On April 2, 2020, Linear launched CSV export for Android.';
        expect(draft([{ original }, { original: released }]).features[0]?.availability?.stage).toBe('RELEASED');
      }
    );

    it('dates an attached beta from its own clause when the cited capability omits the date', () => {
      const capability = 'Linear CSV export is now available.';
      const original =
        capability +
        ' Linear CSV export entered private beta for Android on March 1, 2020, with general availability planned for June 1, 2020.';
      const released = 'On July 2, 2020, Linear launched CSV export for Android.';
      const result = draft([{ original, excerpt: capability }, { original: released }]);
      expect(result.features[0]?.availability).toMatchObject({
        stage: 'RELEASED',
        historicalAnchors: expect.arrayContaining([expect.objectContaining({ excerpt: original })]),
      });
    });

    it('does not borrow beta scope from another feature mentioned in a forecast', () => {
      const original =
        'On March 1, 2020, Linear PDF export entered private beta for Android, but Linear CSV export is planned for June 1, 2020.';
      const forecast = draft([{ original }]);
      expect(forecast.features).toEqual([]);
      expect(forecast.heldFeatures?.[0]?.availability).toMatchObject({
        stage: 'PLANNED',
        anchor: { excerpt: original },
      });
    });

    it('keeps a translated forecast when a separate proposal cites release of another feature', () => {
      const differentlyNamed = 'On April 2, 2020, Linear released PDF export to all customers.';
      const result = draft(
        [
          { original: scheduled, proposalName: translated },
          { original: differentlyNamed, proposalName: translated, sourceName: 'PDF export' },
        ],
        true,
        translated
      );
      expect(result.features).toEqual([]);
      expect(result.heldFeatures?.[0]?.availability).toMatchObject({
        stage: 'PLANNED',
        anchor: { excerpt: scheduled },
      });
    });

    it('keeps a publisher beta under the original name when an unrelated alias omits its citation', () => {
      const localBeta = 'On March 1, 2020, Linear 예약 보고서 entered private beta.';
      const differentlyNamed = 'On April 2, 2020, Linear released PDF export to all customers.';
      const result = draft(
        [
          { original: differentlyNamed, sourceName: 'PDF export' },
          { original: localBeta, uncited: true },
        ],
        false,
        '예약 보고서'
      );
      expect(result.features).toEqual([]);
      expect(result.heldFeatures?.[0]).toMatchObject({
        name: '예약 보고서',
        availability: { stage: 'LIMITED_BETA', anchor: { excerpt: localBeta } },
      });
    });

    it('does not borrow the beta stage of a sibling capability citing the requested feature', () => {
      const result = draft([
        { original: 'Linear CSV export lets you save issue rows.', summary: 'Export issue rows.' },
        {
          original: 'Linear Pinned filters lets you narrow CSV export rows.',
          extraSnippets: ['On March 1, 2020, Linear Pinned filters entered private beta.'],
        },
      ]);
      expect(result.features[0]?.name).toBe('CSV export');
      expect(result.heldFeatures).toBeUndefined();
    });

    it('retains all platforms listed in a Korean beta qualifier', () => {
      const original = 'On March 1, 2020, Linear CSV export는 Android와 iOS에서 비공개 베타입니다.';
      const partialRelease = draft([{ original }, { original: iosLaunch }]);
      expect(partialRelease.features).toEqual([]);
      expect(partialRelease.heldFeatures?.[0]?.availability).toMatchObject({
        stage: 'LIMITED_BETA',
        anchor: { excerpt: original },
      });
      const released = 'On April 2, 2020, Linear launched CSV export for Android and iOS.';
      expect(draft([{ original }, { original: released }]).features[0]?.availability?.stage).toBe('RELEASED');
    });

    it.each([
      [scheduled, undefined],
      ['Linear CSV export lets you export rows.', 'Linear CSV export: Scheduled for March 1, 2020'],
    ])('keeps a verified forecast when generated copy adds an unsupported price (%s)', (original, title) => {
      const result = draft(
        [
          { original, title, summary: 'CSV export will be free.' },
          {
            original: 'Linear Pinned filters lets teams pin saved filters.',
            proposalName: 'Pinned filters',
            summary: 'Pin saved filters.',
          },
        ],
        true
      );
      expect(result.features.map(feature => feature.name)).toEqual(['Pinned filters']);
      const forecast = title ?? original;
      expect(result.heldFeatures?.[0]).toMatchObject({
        summary: forecast,
        availability: { stage: 'PLANNED', anchor: { excerpt: forecast } },
      });
    });

    it('uses attributable current releases and preserves their verified conditions', () => {
      expect(draft([{ original: scheduled }, { original: release }], false, translated).features[0]).toMatchObject({
        name: 'CSV export',
        availability: { stage: 'RELEASED', anchor: { excerpt: release } },
      });
      const wrongFeature = draft(
        [{ original: scheduled, summary: '화상 회의 중 다른 참가자에게 화면을 공유합니다.' }, { original: release }],
        false,
        '화면 공유'
      );
      expect(wrongFeature.features).toEqual([]);
      expect(wrongFeature.heldFeatures?.[0]).toMatchObject({
        name: '화면 공유',
        availability: { stage: 'REVIEW_REQUIRED', anchor: { excerpt: release } },
      });
      const differentOperation = draft(
        [{ original: scheduled, summary: 'CSV 파일에서 이슈를 가져옵니다.' }, { original: release }],
        false,
        'CSV 가져오기'
      );
      expect(differentOperation.features).toEqual([]);
      expect(differentOperation.heldFeatures?.[0]).toMatchObject({
        name: 'CSV 가져오기',
        availability: { stage: 'REVIEW_REQUIRED' },
      });
      expect(draft([{ original: scheduled }, { original: sibling }], false, translated).features).toEqual([]);
      const namedForecast = 'Linear plans to launch CSV export on March 1, 2020.';
      const namedRelease = 'On April 2, 2020, Linear CSV export became generally available to all customers.';
      const localizedForecast = 'Linear는 2020년 3월 1일 CSV 내보내기를 출시할 예정입니다.';
      const otherFeatureRelease = namedRelease.replace('CSV export', 'PDF export');
      for (const forecast of [namedForecast, localizedForecast]) {
        expect(draft([{ original: forecast }, { original: otherFeatureRelease }], false, translated).features).toEqual(
          []
        );
      }
      expect(
        draft([{ original: namedForecast }, { original: namedRelease }], false, translated).features[0]?.availability
          ?.stage
      ).toBe('RELEASED');
      const localizedRelease = 'Linear는 2020년 4월 2일 CSV 내보내기를 모든 고객에게 출시했습니다.';
      expect(
        draft([{ original: localizedForecast }, { original: localizedRelease }], false, translated).features[0]
          ?.availability?.stage
      ).toBe('RELEASED');
      const bilingualProposals = draft(
        [
          { original: namedForecast, proposalName: translated },
          { original: namedRelease, proposalName: 'CSV export' },
        ],
        true
      );
      expect(bilingualProposals.heldFeatures).toBeUndefined();
      expect(bilingualProposals.features.map(feature => feature.availability?.stage)).toEqual(['RELEASED']);
      const translatedRows = draft(
        [
          { original: scheduled, proposalName: translated },
          { original: release, proposalName: translated },
        ],
        true
      );
      expect(translatedRows.heldFeatures).toBeUndefined();
      expect(translatedRows.features.map(feature => feature.availability?.stage)).toEqual(['RELEASED']);
      const documentedForecast = draft(
        [
          { original: scheduled, proposalName: translated },
          { original: 'Linear CSV export lets you select columns.', proposalName: translated },
        ],
        true
      );
      expect(documentedForecast.features).toEqual([]);
      expect(documentedForecast.heldFeatures?.map(feature => feature.availability?.stage)).toEqual(['PLANNED']);
      const possibleRelease = 'On April 2, 2020, Linear launched CSV export?';
      expect(draft([{ original: scheduled }, { original: possibleRelease }]).features).toEqual([]);
      const datedRelease = release.slice(0, -1);
      for (const name of ['PDF export', 'CSV export']) {
        const combined = `${datedRelease}, but ${name} remains in private beta for invited admins.`;
        const result = draft([{ original: scheduled }, { original: combined, excerpt: datedRelease }]);
        if (name === 'PDF export') expect(result.features[0]?.availability?.stage).toBe('RELEASED');
        else expect(result.features).toEqual([]);
      }
      const earlierBetaName = 'CSV export (private beta)';
      expect(draft([{ original: beta }, { original: release }], false, earlierBetaName).features[0]).toMatchObject({
        name: 'CSV export',
        availability: { stage: 'RELEASED' },
      });
      for (const original of [
        'On April 2, 2020, Linear released CSV export (GA) to all customers.',
        'On April 2, 2020, Linear is pleased to announce the general availability of CSV export to all customers.',
      ]) {
        expect(draft([{ original: scheduled }, { original }]).features[0]?.availability?.stage).toBe('RELEASED');
      }
      const closedBeta = 'Linear CSV export is accessible exclusively to members of the closed testing cohort.';
      expect(draft([{ original: closedBeta }]).heldFeatures?.[0]?.availability?.stage).toBe('LIMITED_BETA');
      const scheduledBeta = 'Linear is planning a private beta for CSV export next month.';
      expect(
        draft([{ original: scheduledBeta, availabilityHold: 'PLANNED' }]).heldFeatures?.[0]?.availability?.stage
      ).toBe('PLANNED');
      for (const original of [
        'Linear CSV export is available to participants in the alpha program.',
        'Linear CSV export is available to selected workspace administrators.',
      ]) {
        expect(draft([{ original }]).heldFeatures?.[0]?.availability?.stage).toBe('REVIEW_REQUIRED');
      }
      const planningCapability = 'Linear helps teams estimate when a project will be released.';
      expect(
        draft(
          [{ original: planningCapability, summary: 'Estimate when a project will be released.' }],
          false,
          'Release planning'
        ).features
      ).toHaveLength(1);
      const aprilLaunch = 'On April 2, 2020, Linear launched CSV export for Android.';
      const juneLaunch = 'On June 2, 2020, Linear launched CSV export for iOS.';
      const mayAndroidBeta = 'On May 1, 2020, Linear CSV export entered private beta for Android.';
      expect(
        draft([
          { original: mayAndroidBeta },
          {
            original: aprilLaunch,
            excerpt: 'Linear launched CSV export',
            extraSnippets: [juneLaunch],
          },
        ]).features
      ).toEqual([]);
      const narrowedRelease = 'On June 2, 2020, Linear launched CSV export.';
      const onlyWindows = 'Windows is the sole supported operating system.';
      expect(
        draft([
          { original: mayAndroidBeta },
          { original: `${narrowedRelease} ${onlyWindows}`, excerpt: narrowedRelease },
        ]).features
      ).toEqual([]);
      const onlyIOS = 'This feature is only available on iOS.';
      const recoveredScope = [narrowedRelease, onlyIOS].join(' ');
      expect(draft([{ original: recoveredScope, excerpt: narrowedRelease }]).features[0]?.scopeAnchors).toContainEqual({
        sourceId: 'claim-0',
        productScope: 'TARGET',
        excerpt: recoveredScope,
      });
      const teamBeta = 'On March 1, 2020, Linear CSV export entered private beta for invited admins on the Team plan.';
      const enterpriseOnly = 'Linear CSV export is only available to customers on the Enterprise plan.';
      expect(
        draft([{ original: teamBeta }, { original: narrowedRelease }, { original: enterpriseOnly, scope: true }])
          .features
      ).toEqual([]);
      expect(
        draft([
          { original: teamBeta },
          { original: narrowedRelease + ' This feature requires the Enterprise plan.', excerpt: narrowedRelease },
        ]).features
      ).toEqual([]);
      const regionalLaunch = 'On April 2, 2020, Linear launched CSV export in Canada.';
      expect(draft([{ original: canadaBeta }, { original: regionalLaunch }]).features[0]?.availability?.stage).toBe(
        'RELEASED'
      );
      const scopeTitle = 'CSV export for iOS';
      const titledRelease = draft([{ original: iosBeta }, { original: release, title: scopeTitle }]).features[0];
      expect(titledRelease?.availability?.stage).toBe('RELEASED');
      expect(titledRelease?.scopeAnchors).toContainEqual({
        sourceId: 'claim-1',
        productScope: 'TARGET',
        excerpt: scopeTitle,
      });
      const announcing = 'On April 2, 2020, Linear announced CSV export is now generally available.';
      expect(draft([{ original: scheduled }, { original: announcing }]).features[0]?.availability?.stage).toBe(
        'RELEASED'
      );
      const graduation =
        'On April 2, 2020, Linear moved CSV export out of beta and made it available to all customers.';
      expect(draft([{ original: beta }, { original: graduation }]).features[0]?.availability?.stage).toBe('RELEASED');
      for (const qualifier of ['only on iOS', 'on iOS only', 'exclusively on iOS']) {
        const original = `On April 2, 2020, Linear CSV export became generally available ${qualifier}.`;
        expect(draft([{ original: iosBeta }, { original }]).features[0]?.availability?.stage).toBe('RELEASED');
      }
      const androidWithdrawal =
        'On May 1, 2020, Linear CSV export was withdrawn from Android and returned to private beta for iOS.';
      const docs = 'Linear CSV export lets workspace administrators select columns.';
      const afterWithdrawal = draft([
        { original: aprilLaunch },
        { original: androidWithdrawal, availabilityHold: 'LIMITED_BETA' },
        { original: juneLaunch },
        { original: docs },
        { original: aprilLaunch, scope: true, sourceIndex: 0 },
      ]).features[0];
      expect(afterWithdrawal?.availability?.historicalAnchors?.map(anchor => anchor.excerpt)).toContain(aprilLaunch);
      expect(afterWithdrawal?.anchors.map(anchor => anchor.excerpt)).toEqual([juneLaunch, docs]);
      expect(afterWithdrawal?.scopeAnchors?.map(anchor => anchor.excerpt)).toEqual([juneLaunch]);
      const worldwideRelease = 'On May 2, 2020, Linear released CSV export globally.';
      for (const history of [
        [canadaRelease, worldwideRelease],
        [worldwideRelease, canadaRelease],
      ]) {
        expect(
          draft([{ original: beta + ' ' + audience, excerpt: beta }, ...history.map(original => ({ original }))], true)
            .features[0]?.availability?.anchor.excerpt
        ).toBe(worldwideRelease);
      }
      const sourceWithLaterRelease = [scheduled, release].join(' ');
      expect(
        draft([{ original: sourceWithLaterRelease, excerpt: scheduled, availabilityHold: 'PLANNED' }]).features[0]
          ?.availability
      ).toMatchObject({ stage: 'RELEASED', anchor: { excerpt: release } });
      const beforeTargetDate = 'On February 20, 2020, Linear released CSV export after the announcement.';
      expect(draft([{ original: scheduled }, { original: beforeTargetDate }]).features[0]?.availability?.stage).toBe(
        'RELEASED'
      );
      for (const original of [
        'On April 2, 2020, Linear CSV export is out of private beta and now generally available to all customers.',
        'As of April 2, 2020, Linear CSV export is generally available to every customer.',
      ]) {
        expect(draft([{ original: beta }, { original }]).features[0]?.availability?.stage).toBe('RELEASED');
      }
      const repeatedHeading = 'Linear CSV export is now available';
      const formalBody = `On April 2, 2020, ${repeatedHeading} to all customers.`;
      const fullRelease = { original: formalBody, excerpt: repeatedHeading, title: repeatedHeading };
      expect(draft([{ original: scheduled }, fullRelease]).features[0]?.availability).toMatchObject({
        stage: 'RELEASED',
        anchor: { excerpt: formalBody },
      });
      expect(
        draft([
          { original: scheduled },
          { ...fullRelease, original: `${formalBody} It is available by invitation only.` },
        ]).features
      ).toEqual([]);
      const koreanForecast = 'Linear는 CSV export를 2020년 3월 1일 출시할 예정입니다.';
      const koreanRelease = 'Linear는 2020년 4월 2일 CSV export를 정식 출시했습니다.';
      expect(draft([{ original: koreanForecast }, { original: koreanRelease }]).features[0]?.availability?.stage).toBe(
        'RELEASED'
      );
      expect(
        draft([{ original: koreanForecast }, { original: koreanRelease.replace('정식', '정식으로') }]).features[0]
          ?.availability?.stage
      ).toBe('RELEASED');
      const buildQuote = 'Linear lets release managers generate beta builds for testing.';
      expect(draft([{ original: buildQuote }], false, 'Build generation').features).toHaveLength(1);
      const koreanBuildQuote = 'Linear는 공개 베타 버전을 관리하는 기능을 제공합니다.';
      expect(draft([{ original: koreanBuildQuote }], false, '버전 관리').features).toHaveLength(1);
      const regionAudience = 'Only workspace admins in Canada can participate.';
      const contextualRegion = [beta, regionAudience].join(' ');
      expect(
        draft([{ original: contextualRegion, excerpt: beta }, { original: canadaRelease }]).features[0]?.availability
          ?.stage
      ).toBe('RELEASED');
      expect(draft([{ original: contextualRegion, excerpt: beta }, { original: usRelease }]).features).toEqual([]);
      const betaFeedback = 'On April 2, 2020, Linear launched Beta Feedback for all customers.';
      expect(draft([{ original: betaFeedback }], false, 'Beta Feedback').features[0]?.availability?.stage).toBe(
        'RELEASED'
      );
      const privateBetaName = 'CSV export (private beta)';
      const privateBetaQuote = `Linear ${privateBetaName} lets workspace administrators export rows.`;
      expect(
        draft([{ original: privateBetaQuote }], false, privateBetaName).heldFeatures?.[0]?.availability?.stage
      ).toBe('LIMITED_BETA');
      const laterNamedBeta =
        'On May 1, 2020, Linear CSV export (private beta) is available only to invited administrators.';
      const duplicateRelease = draft(
        [{ original: release }, { original: laterNamedBeta, proposalName: privateBetaName }],
        true
      );
      expect(duplicateRelease.features).toEqual([]);
      expect(duplicateRelease.heldFeatures?.map(feature => feature.availability?.stage)).toEqual(['LIMITED_BETA']);
      const upcomingName = 'Upcoming release: CSV export';
      const upcomingQuote = `${upcomingName} lets workspace administrators export rows.`;
      expect(draft([{ original: upcomingQuote }], false, upcomingName).heldFeatures?.[0]?.availability?.stage).toBe(
        'PLANNED'
      );
      const upcomingInvoices = 'On April 2, 2020, Linear released Upcoming invoices to all customers.';
      expect(draft([{ original: upcomingInvoices }], false, 'Upcoming invoices').features[0]?.availability?.stage).toBe(
        'RELEASED'
      );
      const ordinaryReminder = 'Linear sends notifications for upcoming issue due dates.';
      expect(draft([{ original: ordinaryReminder }], false, 'Issue reminders').features).toHaveLength(1);
      const siblingScope = 'Linear PDF export is generally available on Android.';
      const contextualIOSBeta = draft([
        { original: iosBeta + ' ' + siblingScope, excerpt: iosBeta },
        { original: iosLaunch },
      ]);
      expect(contextualIOSBeta.features[0]?.availability?.stage).toBe('RELEASED');
      const globalCSVRelease = 'On April 2, 2020, Linear launched CSV export.';
      for (const followingScope of [
        'This feature is only available on iOS.',
        'This feature is available only for customers on the Enterprise plan.',
      ]) {
        const narrowed = draft([
          { original: androidBeta },
          { original: globalCSVRelease + ' ' + followingScope, excerpt: globalCSVRelease },
        ]);
        expect(narrowed.features).toEqual([]);
        expect(narrowed.heldFeatures?.[0]?.availability?.stage).toBe('LIMITED_BETA');
      }
      expect(draft([{ original: beta }, { original: release, external: true }]).features).toEqual([]);
    });

    it.each([
      ['안 읽은 메시지 모아 보기', 'Linear에서 아직 읽지 않은 메시지만 모아 볼 수 있습니다.'],
      ['미완료 작업 보기', 'Linear는 아직 끝내지 않은 작업을 한곳에 보여 줍니다.'],
      ['담당자 추천', 'Linear는 아직 담당자가 없는 이슈에 담당자를 추천합니다.'],
      ['카드값 예측', 'Linear는 다음 달 카드값을 미리 계산해 제공합니다.'],
      ['일정 공유', 'Linear는 다음 주 일정을 정리해 팀에 공개합니다.'],
      ['송금 확인증', 'Linear는 송금하면 곧바로 확인증을 제공합니다.'],
      ['세금 신고', 'Linear는 5월 31일까지 종합소득세 신고를 지원합니다.'],
      ['거래 내역', 'Linear는 1월 1일부터 3월 31일까지의 거래 내역을 제공합니다.'],
      ['모의고사', 'Linear는 시험을 준비 중인 학생에게 모의고사를 제공합니다.'],
      ['예약 발송', 'Linear messages can be set to send at a specific time.'],
      ['예약 게시물', 'Linear shows posts scheduled for the week on one calendar.'],
      ['미처리 이슈', 'Linear lists issues that are not yet assigned to a teammate.'],
      ['안 읽은 메시지', 'Linear shows messages you have not yet read.'],
      ['미완료 작업', 'Linear groups tasks not yet completed by due date.'],
      ['자동 페이지 추가', 'When a task is done, Linear will add a new page to your database.'],
      ['자동 알림', 'If someone mentions you, Linear will automatically open the thread.'],
      ['파일 동기화', 'The latest version of all your files and folders will be available across every device.'],
      ['비공개 보드', 'Linear는 초대받은 사람만 볼 수 있는 비공개 보드를 제공합니다.'],
      ['페이지 공유', '초대받은 사용자만 페이지에 액세스할 수 있습니다.'],
      ['문서 공유', 'Linear에서는 선택된 사용자에게만 문서를 공개할 수 있습니다.'],
    ])('제공 중인 기능의 설명을 출시 예고나 제한 제공으로 읽지 않는다 (%s)', (featureName, original) => {
      for (const summary of ['기능을 설명합니다.', original]) {
        const result = draft([{ original, summary }], false, featureName);
        expect(result.heldFeatures ?? []).toEqual([]);
        expect(result.features).toHaveLength(1);
      }
    });

    it.each([
      ['PLANNED', 'Linear의 CSV export는 곧 출시됩니다.'],
      ['PLANNED', 'Linear의 CSV export는 2026년 3월 1일에 출시됩니다.'],
      ['PLANNED', 'Linear의 CSV export는 곧바로 쓸 수 있도록 다음 달 출시됩니다.'],
      ['PLANNED', 'Linear의 CSV export는 아직 출시되지 않은 기능입니다.'],
      ['PLANNED', 'Linear는 아직 CSV export를 지원하지 않습니다.'],
      ['PLANNED', 'Linear에서는 아직 CSV export를 쓸 수 없습니다.'],
      ['PLANNED', 'Linear에서 아직 읽지 않은 메시지를 내려받는 CSV export는 다음 달 출시됩니다.'],
      ['PLANNED', 'Linear에서 준비 중인 기능은 CSV export입니다.'],
      ['PLANNED', 'Linear는 학생을 위한 CSV export를 준비 중입니다.'],
      ['PLANNED', 'Linear는 다음 달 CSV export를 제공합니다.'],
      ['PLANNED', 'Linear는 다음 달 카드값을 보여 주는 CSV export를 출시합니다.'],
      ['PLANNED', 'Linear는 5월 31일부터 CSV export를 지원합니다.'],
      ['PLANNED', 'Linear는 5월 31일까지 CSV export를 출시합니다.'],
      ['PLANNED', 'Linear CSV export is not yet available.'],
      ['PLANNED', 'Linear CSV export is set to launch in March.'],
      ['PLANNED', 'When the beta ends, Linear will add CSV export for your team.'],
      ['PLANNED', 'When you upgrade, Linear will add CSV export to your workspace.'],
      ['PLANNED', 'If enough people ask, Linear will add CSV export.'],
      ['PLANNED', 'Linear CSV export will be available across every device.'],
      ['REVIEW_REQUIRED', 'Linear의 CSV export는 초대받은 관리자만 이 기능을 사용할 수 있습니다.'],
      ['REVIEW_REQUIRED', 'Linear는 초대받은 고객에게만 CSV export를 제공합니다.'],
      ['REVIEW_REQUIRED', 'Linear는 초대받은 사람만 CSV export를 이용할 수 있습니다.'],
      ['REVIEW_REQUIRED', 'Linear는 선택된 사용자에게만 CSV export를 공개합니다.'],
    ] as const)('출시 예고와 제한 제공은 계속 보류한다 (%s: %s)', (stage, original) => {
      const result = draft([{ original }]);
      expect(result.features).toEqual([]);
      expect(result.heldFeatures?.[0]?.availability).toMatchObject({ stage, anchor: { excerpt: original } });
    });

    it.each([
      'Linear will add AI summaries when you update the app.',
      'When you upgrade, Linear will add CSV export to your workspace.',
      'When you upgrade, Linear will add a calendar view to your workspace.',
      'When you update, Linear will add a page builder for your team.',
      'Whenever you update, Linear will introduce the new summary feature for you.',
      'Your files will be available in AI summaries.',
      'Linear는 다음 달부터 AI summaries를 지원합니다.',
      'Linear는 아직 AI summaries를 지원하지 않습니다.',
    ])('기능 이름을 번역해 원문의 이름과 달라도 출시 예고를 보류한다 (%s)', original => {
      for (const featureName of ['AI 요약', 'CSV 내보내기']) {
        const result = draft([{ original }], false, featureName);
        expect(result.features).toEqual([]);
        expect(result.heldFeatures).toHaveLength(1);
      }
    });

    it.each([
      'Linear는 현재 일부 사용자에게만 문서를 편집하는 AI 기능을 제공합니다.',
      'Linear는 선정된 고객에게만 문서를 공유하는 새 기능을 공개합니다.',
      '선택된 워크스페이스에만 문서를 조회하는 AI 요약이 제공됩니다.',
      '초대받은 사용자만 문서를 편집하는 AI 기능을 사용할 수 있습니다.',
      '초대받은 사용자만 문서를 편집하는 AI 요약을 쓸 수 있습니다.',
      '초대받은 사용자만 볼 수 있는 페이지에서 AI 요약을 제공합니다.',
    ])('제한된 사용자에게만 주는 기능은 콘텐츠의 공유 권한으로 읽지 않고 보류한다 (%s)', original => {
      const result = draft([{ original }], false, 'AI 요약');
      expect(result.features).toEqual([]);
      expect(result.heldFeatures).toHaveLength(1);
    });

    it.each([
      'Linear의 AI 요약은 아직 일반 사용자에게 보이지 않는 내부 테스트 기능입니다.',
      'Linear의 AI 요약은 아직 안정화되지 않은 초기 실험 기능입니다.',
      'Linear의 AI 요약은 아직 다듬어지지 않은 초기 단계입니다.',
      'Linear는 아직 일부 계정에서 보이지 않는 AI 요약을 소개합니다.',
      'Linear의 AI 요약은 아직 완료되지 않은 프로젝트입니다.',
      'Linear의 AI 요약은 아직 완료되지 않은 작업이라 일부만 보입니다.',
      'Linear의 AI 요약은 아직 정식 버전이 없는 실험 기능입니다.',
      'Linear는 아직 검증되지 않은 AI 요약을 소개합니다.',
      'Linear는 5월 31일까지 AI 요약을 제공합니다.',
    ])('기능 자체의 단계를 말한 문장은 다루는 항목의 상태로 읽지 않고 보류한다 (%s)', original => {
      const result = draft([{ original }], false, 'AI 요약');
      expect(result.features).toEqual([]);
      expect(result.heldFeatures).toHaveLength(1);
    });

    it.each([
      'With the upcoming Linear update, your notes will be available offline.',
      'In the new version of Linear, your notes will be available offline.',
      'Your notes will be available offline with the upcoming Linear update.',
      'Your notes will be available offline once we finish the Linear sync engine.',
      'After the Linear upgrade, your files will be accessible on all devices.',
      'After an app update, Linear will add the links to your notes.',
      'Linear video calls are not yet live.',
      'Linear video calls are not yet open to everyone.',
      'Linear video calls are not yet generally available.',
      'Linear video calls are not yet rolled out.',
      'Linear video calls are not yet accessible.',
      'Linear notes are not yet synced across devices.',
      'Linear documents are not yet translated into Korean.',
      'Linear issues are not yet assigned automatically.',
      'Linear video calls that are not yet live appear in the roadmap.',
    ])('항목의 상태가 아니라 기능의 출시를 말한 영어 문장은 보류한다 (%s)', original => {
      const result = draft([{ original }], false, '오프라인 노트');
      expect(result.features).toEqual([]);
      expect(result.heldFeatures).toHaveLength(1);
    });

    it.each([
      '받은편지함은 아직 읽지 않은 메시지만 모아 보는 기능입니다.',
      'Linear는 아직 읽지 않은 메시지를 모아 보는 서비스를 제공합니다.',
      'Linear는 아직 답장하지 않은 고객 문의를 찾아 주는 앱입니다.',
      'Linear에서 아직 처리되지 않은 요청만 골라 볼 수 있습니다.',
      'Linear는 아직 팀원이 확인하지 않은 문서를 표시하는 기능을 제공합니다.',
      'Linear는 아직 마감일이 없는 작업을 모아 두는 기능입니다.',
      'Linear는 아직 사용하지 않은 쿠폰을 놓치지 않게 알려 줍니다.',
      'Linear는 아직 답변이 없는 질문을 모아 보는 화면을 제공합니다.',
      'Linear는 아직 받지 않은 택배를 알려 주는 서비스를 제공합니다.',
      'Linear는 아직 분류되지 않은 지출을 정리하는 기능입니다.',
      'Linear는 아직 먹지 않은 약을 알려 줍니다.',
      'Linear는 다음 달 구독료를 계산해 주는 서비스를 제공합니다.',
      'Linear에서는 초대받은 팀원만 댓글을 달 수 있습니다.',
      'Linear는 초대받은 사람만 볼 수 있는 캘린더로 일정을 관리하는 서비스를 제공합니다.',
      'Linear는 초대받은 멤버만 참여할 수 있는 회의를 여는 서비스입니다.',
      'Linear는 초대받은 친구만 볼 수 있는 비공개 스토리를 올리는 기능을 제공합니다.',
      'Linear는 다음 달 카드값을 미리 계산해 주는 서비스를 제공합니다.',
      'Linear는 다음 달 카드값을 미리 보여 주는 기능입니다.',
      'Linear에서 다음 달 예산을 미리 정할 수 있습니다.',
      'Linear는 다음 주 일정을 한눈에 보여 주는 위젯을 제공합니다.',
      'Linear는 다음 주 회의를 요약하는 AI 기능을 제공합니다.',
      'Linear는 5월 31일까지 종합소득세 신고를 돕는 서비스를 제공합니다.',
      'Linear는 5월 31일까지 부가세 납부를 지원하는 기능입니다.',
      'Linear는 초대받은 사람만 볼 수 있는 보드를 만들어 업무를 관리할 수 있습니다.',
      'Linear는 초대받은 사람만 볼 수 있는 보드를 만드는 기능입니다.',
      'Linear는 초대받은 팀원만 편집할 수 있는 문서를 만드는 서비스를 제공합니다.',
      'Linear에서는 초대받은 사람만 들어올 수 있는 채널에서 업무를 논의할 수 있습니다.',
      'Linear의 비공개 보드는 초대받은 사람만 볼 수 있는 보드입니다.',
      'Linear에서는 초대받은 사람만 문서를 편집할 수 있게 설정할 수 있습니다.',
      'Linear는 초대받은 사람만 문서를 볼 수 있도록 하는 기능을 제공합니다.',
      'Linear는 선택된 사용자에게만 문서를 공유할 수 있는 기능입니다.',
      'Linear에서는 일부 사용자에게만 편집 권한을 줄 수 있습니다.',
      'When you update a task, Linear will add a comment to the issue.',
      'When you update the status of an issue, Linear will add a comment to the thread.',
      'When someone posts an update, Linear will add a comment to the project.',
      'When someone requests a review, Linear will add a comment to the issue.',
      'If a task is due tomorrow, Linear will add a reminder to your calendar.',
      'Whenever you upload a new version, Linear will add a link to the page.',
      'Linear shows which issues are not yet assigned.',
      'Linear is an inbox for messages you have not yet answered.',
      'Linear lets you find documents that have not yet been approved.',
      'All your notes will be available offline.',
      '비공개 페이지는 초대받은 사람만 볼 수 있습니다.',
      '비공개 보드는 초대받은 사람만 접근할 수 있습니다.',
      '페이지를 초대받은 사람만 볼 수 있게 설정할 수 있습니다.',
      '초대받은 사용자만 이 문서를 볼 수 있습니다.',
      'Linear의 비공개 채널에는 초대받은 팀원만 들어올 수 있습니다.',
      'Linear에서는 프로젝트를 초대받은 사람만 열 수 있도록 설정합니다.',
      '비공개 문서는 기본적으로 초대받은 사람만 편집할 수 있어요.',
      '비공개 문서는 워크스페이스에 초대받은 사람만 읽을 수 있습니다.',
      '화상 회의는 초대받은 참석자만 참여할 수 있습니다.',
      '공유 폴더도 초대받은 사람만 열람할 수 있습니다.',
      '비공개 앨범이 초대받은 친구만 볼 수 있게 바뀝니다.',
      '비공개 보드는 초대받은 사람만 함께 편집할 수 있습니다.',
      '초대받은 사람만 해당 페이지에 접근할 수 있습니다.',
      '초대받은 팀원만 공유 폴더를 열 수 있어요.',
      'Linear는 페이지를 초대받은 사람만 볼 수 있게 하는 기능을 제공합니다.',
    ])('다루는 항목의 상태·기록·공유 권한을 설명한 기능은 끝맺음이 달라도 등록 후보로 둔다 (%s)', original => {
      for (const summary of ['기능을 설명합니다.', original]) {
        const result = draft([{ original, summary }], false, '주요 기능');
        expect(result.heldFeatures ?? []).toEqual([]);
        expect(result.features).toHaveLength(1);
      }
    });

    it.each([
      'Linear의 AI 요약은 아직 완료되지 않은 기능입니다.',
      'Linear의 AI 요약은 아직 정리되지 않은 문제가 많은 단계입니다.',
      'Linear의 AI 요약은 아직 읽지 않은 메시지를 지원하지 않습니다.',
      'Linear의 AI 요약은 아직 처리되지 않은 요청을 다루지 못하는 초기 버전입니다.',
      'Linear는 아직 사용할 수 없는 AI 요약을 소개합니다.',
      'Linear는 다음 달 AI 요약을 제공합니다.',
      'Linear는 다음 달 일정을 정리하는 AI 기능을 출시합니다.',
      'Linear는 다음 주 회의를 요약하는 AI 기능을 공개합니다.',
      'Linear는 다음 달부터 카드값을 미리 계산해 주는 서비스를 제공합니다.',
      'Linear는 5월 31일까지 신청하면 AI 요약을 제공합니다.',
      'Linear는 아직 사용하지 않는 AI 요약을 소개합니다.',
      'Linear의 AI 요약은 아직 처리되지 않은 언어가 많은 상태입니다.',
      'Linear는 아직 완성되지 않은 AI 문서 기능을 제공합니다.',
      'Linear는 다음 달 일정 관리 서비스를 제공합니다.',
      'Linear는 7월 25일까지 사전 예약을 한 고객에게 AI 요약을 제공합니다.',
      '초대받은 사람만 댓글을 요약하는 AI 기능을 쓸 수 있습니다.',
      '초대받은 고객만 문서를 볼 수 있는 앱을 이용할 수 있습니다.',
      'Linear는 6월 1일까지 AI 요약 신청을 받고 기능을 제공합니다.',
      '초대받은 사용자만 접근할 수 있는 문서에서 AI 요약을 지원합니다.',
      'Linear는 5월 31일까지 신청한 팀에 AI 요약을 제공합니다.',
      'Linear는 5월 31일까지 신청을 완료하면 AI 기능을 제공합니다.',
      'Linear는 5월 31일까지 신청을 받아 AI 요약을 제공합니다.',
      'Linear는 5월 31일까지 접수한 고객에게 서비스를 제공합니다.',
      '초대받은 사용자만 문서를 요약하는 기능을 이용할 수 있습니다.',
      '초대받은 사람만 볼 수 있는 페이지에서 AI 기능을 사용할 수 있습니다.',
      '초대받은 고객만 볼 수 있는 문서를 요약하는 AI 기능을 제공합니다.',
      '초대받은 팀만 문서를 편집하는 서비스를 이용할 수 있습니다.',
      'Linear는 초대받은 사용자에게만 문서를 편집하는 기능을 제공합니다.',
      'Linear는 일부 사용자에게만 문서를 공유할 수 있는 기능을 제공합니다.',
      'Linear는 선정된 고객에게만 문서를 공유하는 서비스를 제공합니다.',
      '일부 관리자에게만 문서를 공개하는 설정을 지원합니다.',
      'When you update to version 5, Linear will add a page to your notes.',
      'When you update your app, Linear will add a calendar to your workspace.',
      'When you update Linear, it will add a page to your workspace.',
      'Once the new version arrives, Linear will add a page to your notes.',
      'With the next update, Linear will add a page to your notes.',
      'If enough people request it, Linear will add a calendar to your workspace.',
      'If you sign up for the beta, Linear will add a page to your workspace.',
      'Linear documents are not yet approved for offline use.',
      'Linear tasks are not yet completed by the assistant.',
      'All your notes will be available offline in the next version.',
      '이 기능은 초대받은 관리자만 사용할 수 있습니다.',
      'AI 문서 요약은 초대받은 사람만 볼 수 있습니다.',
      '문서 요약 기능은 초대받은 팀만 접근할 수 있습니다.',
      '페이지 분석은 초대받은 사용자만 이용할 수 있습니다.',
      '페이지 분석은 초대받은 사용자만 볼 수 있습니다.',
      'AI 문서는 초대받은 사람만 볼 수 있습니다.',
      'AI 회의 노트는 초대받은 고객만 볼 수 있습니다.',
      '베타 페이지는 초대받은 사용자만 접근할 수 있습니다.',
      '비공개 보드는 초대받은 고객만 사용할 수 있습니다.',
      'AI 요약은 문서에 초대받은 사람만 볼 수 있습니다.',
      'AI 요약은 페이지에서 초대받은 사용자만 볼 수 있습니다.',
      '문서는 AI 요약을 초대받은 사용자만 볼 수 있습니다.',
      '초대받은 사용자만 AI 문서를 볼 수 있습니다.',
      '초대받은 사용자만 요약을 문서에서 볼 수 있습니다.',
      '에버노트는 초대받은 사용자만 접근할 수 있습니다.',
      '비공개 문서는 초대받은 팀만 볼 수 있게 AI 요약을 제공합니다.',
    ])('기능의 출시 전 단계·예고·이용 제한을 말한 문장은 끝맺음이 달라도 보류한다 (%s)', original => {
      const result = draft([{ original }], false, '주요 기능');
      expect(result.features).toEqual([]);
      expect(result.heldFeatures).toHaveLength(1);
    });

    describe('초대받은 사람만 쓰는 대상', () => {
      const withParticle = (noun: string, afterConsonant: string, afterVowel: string) =>
        noun + ((noun.charCodeAt(noun.length - 1) - 0xac00) % 28 > 0 ? afterConsonant : afterVowel);
      const topic = (noun: string) => withParticle(noun, '은', '는');
      const object = (noun: string) => withParticle(noun, '을', '를');
      const at = (noun: string) => `${noun}에`;
      const subject = (noun: string) => withParticle(noun, '이', '가');
      const permissions = [
        { audience: '사람만', attach: object, states: '볼 수 있습니다', because: '볼 수 있어', modifies: '볼 수 있는' },
        { audience: '멤버만', attach: object, states: '열 수 있어요', because: '열 수 있어서', modifies: '열 수 있는' },
        {
          audience: '팀원만',
          attach: at,
          states: '접근할 수 있습니다',
          because: '접근할 수 있어',
          modifies: '접근할 수 있는',
        },
        {
          audience: '사용자만',
          attach: at,
          states: '접근 가능합니다',
          because: '접근 가능해',
          modifies: '접근 가능한',
        },
        {
          audience: '고객만',
          attach: at,
          states: '참여할 수 있습니다',
          because: '참여할 수 있어',
          modifies: '참여할 수 있는',
        },
        { audience: '사람에게만', attach: subject, states: '표시됩니다', because: '표시되어', modifies: '표시되는' },
        { audience: '사람에게만', attach: subject, states: '보입니다', because: '보여서', modifies: '보이는' },
        { audience: '멤버에게만', attach: subject, states: '공개됩니다', because: '공개되어', modifies: '공개되는' },
        {
          audience: '사람에게만',
          attach: object,
          states: '공유합니다',
          because: '공유하도록 설정해',
          modifies: '공유하는',
        },
        { audience: '팀원에게만', attach: object, states: '공개해요', because: '공개하거나', modifies: '공개하는' },
        {
          audience: '멤버에게만',
          attach: object,
          states: '공유할 수 있습니다',
          because: '공유할 수 있어',
          modifies: '공유할 수 있는',
        },
        {
          audience: '사람에게만',
          attach: object,
          states: '공개할 수 있어요',
          because: '공개할 수 있어서',
          modifies: '공개할 수 있는',
        },
      ];
      type Permission = (typeof permissions)[number];
      const orders: [string, (noun: string, permission: Permission) => string][] = [
        ['대상이 앞에 온다', (noun, { audience, states }) => `${topic(noun)} 초대받은 ${audience} ${states}.`],
        [
          '이유로 이어진다',
          (noun, { audience, because }) =>
            `${topic(noun)} 초대받은 ${audience} ${because} 민감한 대화를 나누기 좋습니다.`,
        ],
        ['사람이 앞에 온다', (noun, { audience, attach, states }) => `초대받은 ${audience} ${attach(noun)} ${states}.`],
        [
          '대상을 꾸민다',
          (noun, { audience, modifies }) =>
            `Linear에서는 초대받은 ${audience} ${modifies} ${object(noun)} 만들 수 있습니다.`,
        ],
        [
          '사람이 앞에 오고 기능으로 끝난다',
          (noun, { audience, attach, modifies }) => `초대받은 ${audience} ${attach(noun)} ${modifies} 기능입니다.`,
        ],
      ];
      const contents = ['페이지', '비공개 채널', '워크스페이스', '팀스페이스', '비공개 그룹', '대시보드', '화이트보드'];
      const features = ['이 기능', 'AI 요약', '문서 요약', '페이지 분석', '에버노트', 'AI 문서'];
      const previews = ['알파', '프리뷰', '미리보기', '테스트', '시험', '얼리 액세스', '베타'].map(
        stage => `${stage} 채널`
      );
      const isHeld = (original: string) => draft([{ original }], false, '주요 기능').features.length === 0;
      const sentences = (nouns: string[], write: (noun: string, permission: Permission) => string) =>
        nouns.flatMap(noun => permissions.map(permission => write(noun, permission)));

      it.each(orders)('콘텐츠의 공유 권한은 등록 후보로 둔다 (%s)', (_, write) => {
        expect(sentences(contents, write).filter(isHeld)).toEqual([]);
      });

      it.each(orders)('초대받은 사람만 쓰는 기능은 보류한다 (%s)', (_, write) => {
        expect(sentences(features, write).filter(original => !isHeld(original))).toEqual([]);
      });

      it.each(orders)('출시 전 콘텐츠는 초대받은 사람만 쓴다고 하면 보류한다 (%s)', (_, write) => {
        expect(sentences(previews, write).filter(original => !isHeld(original))).toEqual([]);
      });

      it.each(['사용 가능합니다', '이용 가능해요', '사용할 수 있습니다', '이용할 수 있어 편리합니다'])(
        '콘텐츠라도 초대받은 사람만 %s라고 하면 보류한다',
        states => {
          const originals = [...contents, ...features].flatMap(noun => [
            `${topic(noun)} 초대받은 사람만 ${states}.`,
            `초대받은 관리자만 ${object(noun)} ${states}.`,
          ]);
          expect(originals.filter(original => !isHeld(original))).toEqual([]);
        }
      );

      it('콘텐츠를 초대받은 사람만 쓰는 기능이라고 소개하면 보류한다', () => {
        const introduced = sentences(
          ['화이트보드', '문서', '비공개 페이지', 'AI 요약', '에버노트'],
          (noun, { audience, modifies }) => `${topic(noun)} 초대받은 ${audience} ${modifies} 기능입니다.`
        );
        expect(introduced.filter(original => !isHeld(original))).toEqual([]);
      });

      it.each(['현재', '현재는', '지금은', '우선', '먼저', '당분간', '아직', '아직은'])(
        '%s 초대받은 사람에게만 열었다고 하면 단계적 공개일 수 있어 보류한다',
        timing => {
          const limited = orders.flatMap(([, write]) =>
            sentences(['대시보드'], write).flatMap(sentence => [
              `${timing} ${sentence}`,
              sentence.replace('초대받은', `${timing} 초대받은`),
            ])
          );
          const granted = [
            `${timing} 일부 사용자에게만 문서를 공유할 수 있습니다.`,
            `Linear에서는 ${timing} 일부 사용자에게만 편집 권한을 줄 수 있습니다.`,
          ];
          expect([...limited, ...granted].filter(original => !isHeld(original))).toEqual([]);
        }
      );

      it.each(['사전', '시범', '테스트', '선', '한정', '순차', '단독', '미리', '임시로', '시범적으로', '특별히'])(
        '%s 공개한다고 하면 아직 일부에게만 제공하는 기능일 수 있어 보류한다',
        stage => {
          const originals = ['대시보드', '화이트보드'].flatMap(noun => [
            `초대받은 고객에게만 ${object(noun)} ${stage} 공개합니다.`,
            `초대받은 고객에게만 ${subject(noun)} ${stage} 공개됩니다.`,
            `초대받은 고객에게만 ${stage} ${object(noun)} 공개합니다.`,
            `${topic(noun)} 초대받은 고객에게만 ${stage} 공개합니다.`,
            `${topic(noun)} ${stage} 초대받은 고객에게만 공개됩니다.`,
            `초대받은 고객만 ${object(noun)} ${stage} 볼 수 있습니다.`,
            `초대받은 고객만 볼 수 있는 ${object(noun)} ${stage} 공개합니다.`,
          ]);
          expect(originals.filter(original => !isHeld(original))).toEqual([]);
        }
      );

      it.each(['실시간으로', '브라우저에서', '함께', '자유롭게'])(
        '콘텐츠를 %s 다룬다고 덧붙여도 등록 후보로 둔다',
        manner => {
          const originals = ['비공개 문서', '비공개 페이지', '대시보드'].flatMap(noun => [
            `${topic(noun)} 초대받은 사람만 ${manner} 편집할 수 있습니다.`,
            `${topic(noun)} 초대받은 멤버만 ${manner} 볼 수 있어요.`,
            `${topic(noun)} 초대받은 사람에게만 ${manner} 공유합니다.`,
          ]);
          expect(originals.filter(isHeld)).toEqual([]);
        }
      );

      it.each([
        '비공개 페이지는 초대받은 사람에게만 공개됩니다.',
        '초대받은 사람만 문서를 볼 수 있는 기능입니다.',
        '비공개 문서는 초대받은 사람만 실시간으로 편집할 수 있습니다.',
        '비공개 페이지는 초대받은 사람만 브라우저에서 볼 수 있습니다.',
        '초대받은 사람에게만 문서를 공유합니다.',
        '초대받은 사람에게만 공개하는 페이지를 만들 수 있습니다.',
        '우선순위 보드는 초대받은 사람만 볼 수 있습니다.',
        'Slack은 초대받은 사람에게만 보이는 비공개 채널을 제공합니다.',
        '초대받은 사람에게만 표시되는 비공개 페이지를 지원합니다.',
        '초대받은 사람에게만 노출되는 게시글을 제공합니다.',
        '초대받은 멤버만 채널에서 메시지를 볼 수 있습니다.',
        '초대받은 사람만 프로젝트에서 댓글을 달 수 있습니다.',
        '초대받은 사람만 링크로 회의에 참여할 수 있습니다.',
        '초대받은 사람만 브라우저에서 문서를 편집할 수 있습니다.',
        '지금 초대받은 사람만 볼 수 있는 페이지를 만들어 보세요.',
        '초대받은 사람만 볼 수 있는 페이지를 지금 바로 만들어 보세요.',
        '비공개 문서는 초대받은 사람만 로그인해 볼 수 있습니다.',
        '비공개 문서는 초대받은 사람만 로그인 후 볼 수 있습니다.',
        '비공개 문서는 초대받은 사람만 모바일 앱에서 볼 수 있습니다.',
        '초대받은 팀원만 문서를 동시에 편집할 수 있습니다.',
        '초대받은 사람만 고객 페이지를 볼 수 있습니다.',
        '초대받은 사람만 잠긴 페이지를 볼 수 있습니다.',
        '초대받은 가족 구성원만 앨범을 볼 수 있습니다.',
        '비공개 페이지는 이메일로 초대받은 사람만 볼 수 있습니다.',
        '비공개 페이지는 초대 링크로 초대받은 사람만 볼 수 있습니다.',
        '비공개 채널은 설정에 따라 초대받은 사람에게만 표시됩니다.',
        '비공개 채널은 관리자에게 초대받은 사람만 볼 수 있습니다.',
        '초대받은 사람만 볼 수 있는 페이지를 여러 개 만들 수 있습니다.',
        '초대받은 사람만 볼 수 있는 페이지를 팀별로 만들 수 있습니다.',
        '초대받은 사람만 볼 수 있는 페이지를 새로 만들 수 있습니다.',
        '초대받은 사람만 볼 수 있는 페이지를 간단히 만듭니다.',
        '비공개 문서는 초대받은 사람만 초대 링크로 볼 수 있습니다.',
        '초대받은 사람만 볼 수 있는 페이지를 설정할 수 있습니다.',
        '초대받은 사람만 볼 수 있는 페이지를 활용해 협업합니다.',
        '일부 사용자에게만 관리자 권한을 부여할 수 있습니다.',
        '일부 사용자에게만 읽기 전용 권한을 줄 수 있습니다.',
      ])('콘텐츠를 누가 볼 수 있는지 말한 문장은 등록 후보로 둔다 (%s)', original => {
        expect(isHeld(original)).toBe(false);
      });

      it.each([
        '화이트보드는 초대받은 고객만 접근할 수 있는 기능입니다.',
        '문서는 초대받은 고객만 볼 수 있는 기능입니다.',
        '화이트보드는 현재 초대받은 고객에게만 공개됩니다.',
        '현재 초대받은 고객에게만 대시보드가 공개됩니다.',
        '대시보드는 현재 초대받은 고객만 접근할 수 있습니다.',
        'AI 요약은 초대받은 고객만 페이지에서 볼 수 있습니다.',
        '문서 요약은 초대받은 고객만 링크로 공유할 수 있습니다.',
        '신규 폴더는 초대받은 고객만 링크로 볼 수 있습니다.',
        '문서는 초대받은 고객만 베타에서 볼 수 있습니다.',
        '출시 초기에는 초대받은 고객에게만 대시보드를 공개합니다.',
        '대시보드는 출시 초기에는 초대받은 고객만 볼 수 있습니다.',
        '정식 출시 전까지는 초대받은 고객만 화이트보드에 접근할 수 있습니다.',
        '화이트보드는 정식 출시 전까지 초대받은 고객에게만 공개됩니다.',
        '지금은 초대받은 고객만 대시보드를 볼 수 있으니 신청해 보세요.',
        '초대받은 고객만 페이지에서 AI 요약을 볼 수 있습니다.',
        '대시보드는 초대받은 일부 고객만 볼 수 있습니다.',
        '일부 고객에게만 사전 이용 권한을 부여할 수 있습니다.',
        '초대받은 고객만 볼 수 있는 대시보드를 시범 운영합니다.',
        '초대받은 고객만 볼 수 있는 대시보드를 새로 공개합니다.',
        '초대받은 고객만 볼 수 있는 대시보드를 새로 선보입니다.',
        '초대받은 고객에게만 대시보드를 새로 공개합니다.',
        '초대받은 고객에게만 개편된 대시보드를 공개합니다.',
        '대시보드는 사전에 초대받은 고객에게만 공개됩니다.',
        '초대받은 고객만 볼 수 있는 대시보드를 출시합니다.',
        '초대받은 고객만 볼 수 있는 대시보드 기능을 시범 제공합니다.',
        '문서는 초대받은 고객만 AI로 편집할 수 있습니다.',
        '문서는 초대받은 고객만 요약을 볼 수 있습니다.',
        '초대받은 고객에게만 AI 요약을 공유합니다.',
        '초대받은 고객에게만 새 대시보드를 공개합니다.',
        '초대받은 고객에게만 대시보드가 공개되었습니다.',
        '초대받은 고객에게만 문서를 공유하는 기능을 제공합니다.',
        '초대받은 고객에게만 공개되는 대시보드를 제공합니다.',
        '초대받은 고객에게만 공개하는 화이트보드 기능을 제공합니다.',
        '초대받은 고객에게만 문서를 편집할 수 있는 기능을 제공합니다.',
        '초대받은 베타 사용자만 페이지를 볼 수 있습니다.',
        '초대받은 테스터만 페이지에 접근 가능합니다.',
      ])('제공 대상이나 시험 참여자를 말한 문장은 보류한다 (%s)', original => {
        expect(isHeld(original)).toBe(true);
      });
    });

    it.each(['PLANNED', 'LIMITED_BETA', 'REVIEW_REQUIRED'] as const)(
      '모델이 %s로 표시한 발췌는 기능을 설명한 문장이어도 보류한다',
      availabilityHold => {
        const original = 'Linear에서 아직 읽지 않은 메시지만 모아 볼 수 있습니다.';
        const result = draft([{ original, availabilityHold }], false, '안 읽은 메시지 모아 보기');
        expect(result.features).toEqual([]);
        expect(result.heldFeatures).toHaveLength(1);
      }
    );

    describe('한국어 출시 소식', () => {
      const koreanBeta = '2026년 1월 5일, Linear의 AI 요약은 비공개 베타로 제공됩니다.';
      const afterBeta = (original: string, quote: { external?: boolean } = {}) =>
        draft([{ original: koreanBeta }, { original, ...quote }], false, 'AI 요약');

      it.each([
        '2026년 3월 2일, Linear의 AI 요약이 출시되었습니다.',
        '2026년 3월 2일, Linear의 AI 요약이 출시됐습니다.',
        '2026년 3월 2일, Linear AI 요약 기능이 출시됐어요.',
        '2026년 3월 2일 Linear의 AI 요약이 정식 오픈했습니다.',
        '2026년 3월 2일, Linear가 AI 요약을 정식으로 오픈했습니다.',
        '2026년 3월 2일, Linear의 AI 요약이 정식 출시했어요.',
        '2026년 3월 2일, Linear의 AI 요약이 정식 출시되었어요.',
        'Linear의 AI 요약이 2026년 3월 2일 출시되었습니다.',
        '2026년 3월 2일, 모든 사용자가 Linear의 AI 요약을 사용할 수 있습니다.',
        '2026년 3월 2일, 이제 누구나 Linear의 AI 요약을 이용할 수 있어요.',
        '2026년 3월 2일, Linear의 AI 요약을 모든 사용자가 사용할 수 있습니다.',
      ])('베타 뒤에 나온 공식 출시 문장으로 보류를 푼다 (%s)', original => {
        const result = afterBeta(original);
        expect(result.heldFeatures ?? []).toEqual([]);
        expect(result.features[0]?.availability).toMatchObject({ stage: 'RELEASED', anchor: { excerpt: original } });
      });

      it.each([
        '2025년 12월 1일, Linear의 AI 요약이 출시되었습니다.',
        '2025년 12월 1일, 모든 사용자가 Linear의 AI 요약을 사용할 수 있습니다.',
        '2099년 3월 2일, Linear의 AI 요약이 출시되었습니다.',
        '2026년 3월 2일, Linear의 PDF 요약이 출시되었습니다.',
        '2026년 3월 2일, Linear의 AI 요약 템플릿이 출시되었습니다.',
        '2026년 3월 2일, 모든 사용자가 Linear의 PDF 요약을 사용할 수 있습니다.',
        '2026년 3월 2일, Notion의 AI 요약이 출시되었습니다.',
        '2026년 3월 2일, Linear의 AI 요약이 추가되었습니다.',
        '2026년 3월 2일, Linear의 AI 요약이 출시되지 않았습니다.',
        '2026년 3월 2일, Linear의 AI 요약이 일부 사용자에게만 출시되었습니다.',
        '2026년 3월 2일, 모든 사용자가 Linear의 AI 요약을 사용할 수 없습니다.',
        '2026년 3월 2일, 모든 사용자가 Linear의 AI 요약을 신청할 수 있습니다.',
        'Linear의 AI 요약이 출시되었습니다.',
        '모든 사용자가 Linear의 AI 요약을 사용할 수 있습니다.',
      ])('출시를 확인할 수 없는 문장은 보류를 풀지 않는다 (%s)', original => {
        const result = afterBeta(original);
        expect(result.features).toEqual([]);
        expect(result.heldFeatures).toHaveLength(1);
      });

      it('외부 기사만 있는 출시는 보류를 풀지 않는다', () => {
        const result = afterBeta('2026년 3월 2일, Linear의 AI 요약이 출시되었습니다.', { external: true });
        expect(result.features).toEqual([]);
        expect(result.heldFeatures).toHaveLength(1);
      });

      it.each([
        'Linear의 AI 요약이 출시되었습니다.',
        'Linear에 AI 요약이 새로 출시되었습니다.',
        '모든 사용자가 Linear의 AI 요약을 사용할 수 있습니다.',
        '2026년 3월 2일, Linear의 AI 요약이 출시되었습니다.',
        '2026년 3월 2일, Linear의 AI 요약이 출시되었습니다. 긴 문서를 요약합니다.',
        '2026년 3월 2일, 모든 사용자가 Linear의 AI 요약을 사용할 수 있습니다. 긴 문서를 요약합니다.',
      ])('보류할 근거가 없으면 출시 문장만으로 등록할 수 있다 (%s)', original => {
        const result = draft([{ original, summary: '긴 문서를 짧게 요약합니다.' }], false, 'AI 요약');
        expect(result.features).toHaveLength(1);
        expect(result.heldFeatures ?? []).toEqual([]);
      });
    });

    it('separates ordinary capabilities from rollout restrictions', () => {
      const calendarFeature = 'Linear shows upcoming releases on a calendar.';
      const filterFeature = 'Linear lets workspace admins filter beta versions in search.';
      expect(draft([{ original: calendarFeature }], false, 'Release calendar').features).toHaveLength(1);
      expect(draft([{ original: filterFeature }], false, 'Build filtering').features).toHaveLength(1);
      const csvCapability = 'Linear CSV export lets you select columns.';
      const theFeatureBeta = 'The feature is in private beta for invited workspace admins.';
      expect(
        draft([{ original: csvCapability + ' ' + theFeatureBeta, excerpt: csvCapability }]).heldFeatures?.[0]
          ?.availability?.stage
      ).toBe('LIMITED_BETA');
      const capabilityStatements = [
        ['Notification rules', 'Linear lets admins set up notification rules for when a build is released.'],
        ['Scheduled reports', 'Linear lets teams schedule reports to be released automatically.'],
      ] as const;
      for (const [name, original] of capabilityStatements) {
        expect(draft([{ original }], false, name).features).toHaveLength(1);
      }
      const twoRegions = [canadaBeta, 'Workspace administrators in the United States can participate as well.'].join(
        ' '
      );
      expect(draft([{ original: twoRegions, excerpt: canadaBeta }, { original: canadaRelease }]).features).toEqual([]);
      const siblingBeta = 'CSV export in Calendar remains in private beta.';
      expect(
        draft([{ original: release + ' ' + siblingBeta, excerpt: release }]).features[0]?.availability?.stage
      ).toBe('RELEASED');
      const koreanRestriction = 'Linear CSV export는 일부 사용자에게만 제공됩니다.';
      const adjacentKorean = '이 기능은 일부 사용자에게만 제공됩니다.';
      expect(draft([{ original: koreanRestriction }]).features).toEqual([]);
      expect(
        draft([{ original: beta }, { original: release + ' ' + adjacentKorean, excerpt: release }]).features
      ).toEqual([]);
      const annotatedRestricted =
        'Linear is testing CSV export in an invitation-only beta restricted to workspace admins in Canada.';
      expect(
        draft([{ original: annotatedRestricted, availabilityHold: 'LIMITED_BETA' }]).heldFeatures?.[0]?.availability
          ?.stage
      ).toBe('LIMITED_BETA');
      const searchClaim = 'Linear Search lets teams find issues.';
      const analyticsBeta = 'Linear Search Analytics is in private beta for invited workspace admins.';
      expect(
        draft(
          [{ original: searchClaim }, { original: analyticsBeta, sourceIndex: 0, excerpt: searchClaim }],
          false,
          'Search'
        ).features
      ).toHaveLength(1);
      const previousUS =
        'On March 1, 2020, Linear CSV export entered private beta for invited administrators in the United States.';
      const countryOnly = release + ' This feature is only available in Canada.';
      expect(draft([{ original: previousUS }, { original: countryOnly, excerpt: release }]).features).toEqual([]);
      const betaAndroidScope = 'This feature is available on Android only.';
      const historicalScope = draft([
        { original: androidBeta + ' ' + betaAndroidScope, excerpt: androidBeta },
        { original: betaAndroidScope, scope: true, sourceIndex: 0 },
        { original: release },
      ]);
      expect(historicalScope.features[0]?.availability?.stage).toBe('RELEASED');
      expect(historicalScope.features[0]?.scopeAnchors).toEqual([]);
      expect(
        historicalScope.features[0]?.availability?.historicalAnchors?.map(anchor => anchor.excerpt).join(' ')
      ).toContain(betaAndroidScope);
      expect(
        draft([{ original: 'Linear Release Notes lets teams compare released versions.' }], false, 'Release Notes')
          .features
      ).toHaveLength(1);
      const competingBeta = 'CSV export is in private beta in Calendar.';
      expect(
        draft([{ original: release + ' ' + competingBeta, excerpt: release }]).features[0]?.availability?.stage
      ).toBe('RELEASED');
      const unnamedScope = 'Available only on iOS.';
      expect(
        draft([{ original: androidBeta }, { original: release + ' ' + unnamedScope, excerpt: release }]).features
      ).toEqual([]);
      const historicalPlatform = 'Linear CSV export was available on Android.';
      const separateReleaseProof = [
        { original: beta + ' ' + historicalPlatform, excerpt: beta, extraSnippets: [iosLaunch] },
        { original: iosLaunch, sourceIndex: 0 },
        { original: historicalPlatform, sourceIndex: 0, scope: true },
      ];
      expect(draft(separateReleaseProof).features).toEqual([]);
      const namedWindows = [
        'CSV export is in private beta in Calendar Pro.',
        'CSV export is in private beta in Calendar as of July 1, 2020.',
      ];
      for (const anotherProduct of namedWindows) {
        expect(
          draft([{ original: release + ' ' + anotherProduct, excerpt: release }]).features[0]?.availability?.stage
        ).toBe('RELEASED');
      }
      const trailingCanada = [release, 'This feature is available in Canada only.'].join(' ');
      expect(draft([{ original: previousUS }, { original: trailingCanada, excerpt: release }]).features).toEqual([]);
      const supportsIOS = [release, 'This feature supports only iOS.'].join(' ');
      expect(draft([{ original: androidBeta }, { original: supportsIOS, excerpt: release }]).features).toEqual([]);
      const invalidDate = 'On February 30, 2020, Linear released CSV export.';
      expect(draft([{ original: invalidDate }]).heldFeatures?.[0]?.availability?.stage).toBe('REVIEW_REQUIRED');
      const reminders = 'Linear lets teams set reminders for projects they plan to launch.';
      expect(draft([{ original: reminders }], false, 'Launch reminders').features).toHaveLength(1);
      const koreanOnly = [release, '이 기능은 Android에서만 제공됩니다.'].join(' ');
      expect(draft([{ original: iosBeta }, { original: koreanOnly, excerpt: release }]).features).toEqual([]);
      const unknownProductRelease = draft([{ original: 'CSV export was officially released.' }]);
      expect(unknownProductRelease.features).toEqual([]);
      expect(unknownProductRelease.heldFeatures?.[0]?.availability?.stage).toBe('REVIEW_REQUIRED');
      const closedPreview = 'Linear CSV export is in closed preview.';
      expect(draft([{ original: closedPreview }]).heldFeatures?.[0]?.availability?.stage).toBe('LIMITED_BETA');
      const separatePlanRestriction = 'Linear CSV export is available only for customers on the Enterprise plan.';
      const acrossSources = draft([
        { original: beta },
        { original: release },
        { original: separatePlanRestriction, scope: true },
      ]);
      expect(acrossSources.features).toEqual([]);
      expect(acrossSources.heldFeatures?.[0]?.scopeAnchors?.map(anchor => anchor.excerpt)).toContain(
        separatePlanRestriction
      );
      const proportionalRollout = 'Linear rolled out CSV export to 25% of workspaces on May 1, 2025.';
      expect(draft([{ original: proportionalRollout }]).features).toEqual([]);
      const boundedAccounts = [release, 'This feature is initially restricted to the first 50 accounts.'].join(' ');
      expect(draft([{ original: beta }, { original: boundedAccounts, excerpt: release }]).features).toEqual([]);
      const betaGraduated = 'On May 1, 2025, Linear CSV export moved from private beta to general availability.';
      expect(draft([{ original: beta }, { original: betaGraduated }]).features[0]?.availability?.stage).toBe(
        'RELEASED'
      );
      const koreanGA = 'Linear는 CSV export를 2025년 5월 1일에 모든 고객에게 정식 출시했습니다.';
      expect(draft([{ original: koreanGA }]).features[0]?.availability?.stage).toBe('RELEASED');
      const scopeOnlyIOS = release + ' This release is exclusive to iOS.';
      expect(draft([{ original: androidBeta }, { original: scopeOnlyIOS, excerpt: release }]).features).toEqual([]);
      expect(draft([{ original: androidBeta }, { original: release, title: 'CSV export for iOS' }]).features).toEqual(
        []
      );
      const identifiedCurrentScope = 'Linear CSV export is only available on Android.';
      const preservedCurrentScope = draft([
        { original: androidBeta, extraSnippets: [identifiedCurrentScope] },
        { original: release },
        { original: identifiedCurrentScope, sourceIndex: 0, scope: true },
      ]);
      expect(preservedCurrentScope.features[0]?.scopeAnchors?.map(anchor => anchor.excerpt)).toContain(
        identifiedCurrentScope
      );
      expect(preservedCurrentScope.features[0]?.anchors.map(anchor => anchor.excerpt)).toContain(
        identifiedCurrentScope
      );
      const calendarClaim = 'Calendar supports CSV export.';
      const externalBeta = [calendarClaim, 'CSV export is still in private beta.'].join(' ');
      expect(
        draft([{ original: release }, { original: externalBeta, excerpt: calendarClaim, otherProduct: true }])
          .features[0]?.availability?.stage
      ).toBe('RELEASED');
      for (const regularQuote of [
        'Linear lets teams send notifications to channel members only.',
        'Linear lets teams grant access to channel members only.',
      ]) {
        expect(draft([{ original: regularQuote }], false, 'Team notifications').features).toHaveLength(1);
      }
      const returnedToBeta =
        'On May 1, 2020, Linear moved CSV export back to an invitation-only beta for Canadian workspace administrators.';
      expect(
        draft([{ original: release + ' ' + returnedToBeta, excerpt: release }]).heldFeatures?.[0]?.availability?.stage
      ).toBe('LIMITED_BETA');
      for (const qualifier of [
        'Linear offers CSV export only to invited workspace administrators in Canada.',
        'This rollout is limited to the United States.',
        'This rollout is available exclusively in the United States.',
      ]) {
        const combined = [release, qualifier].join(' ');
        const result = draft([{ original: canadaBeta }, { original: combined, excerpt: release }]);
        expect(result.features).toEqual([]);
        expect(result.heldFeatures?.[0]?.anchors).toContainEqual({
          sourceId: 'claim-1',
          excerpt: combined,
          productScope: 'TARGET',
        });
      }
      const standardPlan = 'Linear CSV export is available only for customers on the Enterprise plan.';
      expect(draft([{ original: standardPlan }]).features[0]?.anchors[0]?.excerpt).toBe(standardPlan);
      expect(draft([{ original: sibling }]).heldFeatures?.[0]?.availability?.stage).toBe('REVIEW_REQUIRED');
      const recordDate = 'Linear released CSV export with support for records dated June 1, 2025 or later.';
      const supportedRecordDate = 'Linear released CSV export with support for records created on June 1, 2025.';
      const betaEvent = 'On May 1, 2025, Linear CSV export entered a private beta for invited workspace admins.';
      expect(draft([{ original: betaEvent }, { original: supportedRecordDate }]).features).toEqual([]);
      expect(draft([{ original: betaEvent }, { original: recordDate }]).features).toEqual([]);
      expect(draft([{ original: restricted }]).heldFeatures?.[0]?.availability?.stage).toBe('REVIEW_REQUIRED');
      const releaseTrain = 'Linear lists CSV export for the next release train.';
      const interpreted = draft([{ original: releaseTrain, availabilityHold: 'PLANNED' }]);
      expect(interpreted.features).toEqual([]);
      expect(interpreted.heldFeatures?.[0]?.availability).toMatchObject({
        stage: 'PLANNED',
        anchor: { excerpt: releaseTrain },
      });
      expect(interpreted.heldFeatures?.[0]?.anchors).toEqual([
        {
          sourceId: 'claim-0',
          excerpt: releaseTrain,
          productScope: 'TARGET',
        },
      ]);
      expect(
        draft([
          {
            original: negated,
            excerpt: 'Linear CSV export is now generally available.',
          },
        ]).heldFeatures?.[0]?.availability?.stage
      ).toBe('PLANNED');
    });

    it('keeps status and quotes from the correct source and feature', () => {
      const held = draft([
        { original: scheduled },
        limited,
        { original: older },
        { original: sibling },
        { original: integration },
      ]);
      expect(held.features).toEqual([]);
      expect(held.heldFeatures?.[0]?.availability).toMatchObject({
        stage: 'LIMITED_BETA',
        anchor: { excerpt: `${beta} ${audience}` },
      });
      expect(draft([{ original: scheduled }, { original: undatedRelease }]).features).toEqual([]);
      for (const original of [
        mixedSubjects,
        productPrefix,
        'On April 2, 2020, Linear released CSV export for enterprise, but PDF export is generally available.',
        'On April 2, 2020, Linear officially released CSV export for Linear Calendar.',
        'On April 2, 2020, Linear officially released CSV export to invited workspace admins.',
        'On April 2, 2020, Linear CSV export is generally available, but only for administrators.',
        'On April 2, 2020, Linear CSV export is officially released to enterprise administrators only.',
        'On April 2, 2020, Linear CSV export was officially released to a pilot group of 10 workspace owners.',
        'On April 2, 2020, Linear CSV export was officially released for enterprise administrators who receive an invitation.',
        'Linear officially launched CSV export out of beta.',
        'On April 2, 2020, Linear CSV export is generally available once workspace administrators receive approval.',
        'On April 2, 2020, Linear released CSV export on the preview channel.',
        'On April 2, 2020, Linear CSV export was officially released as a preview for a handful of design partners.',
        'On April 2, 2020, Linear CSV export is officially released to a hand-picked group of ten workspace administrators.',
      ]) {
        expect(draft([{ original: scheduled }, { original }]).features).toEqual([]);
      }
      const ambiguousAudience =
        'On April 2, 2020, Linear officially released CSV export, while eligibility is determined case by case.';
      expect(draft([{ original: scheduled }, { original: ambiguousAudience }]).features).toEqual([]);
      const staleContent = draft([{ original: release, summary: 'Only invited users can try CSV export.' }]);
      expect(staleContent.features).toEqual([]);
      expect(staleContent.heldFeatures?.[0]?.availability).toMatchObject({
        stage: 'REVIEW_REQUIRED',
        anchor: { excerpt: release },
      });
      const clippedRelease = 'On April 2, 2020, Linear CSV export is generally available';
      expect(
        draft([
          { original: scheduled },
          { original: `${clippedRelease} to the first 50 workspaces.`, excerpt: clippedRelease },
        ]).features
      ).toEqual([]);
      const unlabeledBeta = 'Linear offers CSV export.';
      const uncertainSummary = draft([{ original: unlabeledBeta, summary: 'CSV export is in private beta.' }]);
      expect(uncertainSummary.features).toEqual([]);
      expect(uncertainSummary.heldFeatures?.[0]?.availability).toMatchObject({
        stage: 'REVIEW_REQUIRED',
        anchor: { excerpt: unlabeledBeta },
      });
      const qualifiedTrial = 'Linear made CSV export generally available as an experimental trial.';
      expect(draft([{ original: qualifiedTrial }]).heldFeatures?.[0]?.availability?.stage).toBe('REVIEW_REQUIRED');
      const invitation = 'Access is by invitation only to Canadian administrators.';
      expect(
        draft([{ original: ordinaryAvailability }, { original: separateBeta, scope: true }]).heldFeatures?.[0]
          ?.availability
      ).toMatchObject({ stage: 'LIMITED_BETA', anchor: { excerpt: separateBeta } });
      for (const original of [
        release + ' Availability is limited to invited Canadian administrators.',
        invitation + ' ' + release,
      ]) {
        const result = draft([{ original, excerpt: release }]);
        expect(result.features).toEqual([]);
        expect(result.heldFeatures?.[0]?.availability?.anchor.excerpt).toBe(original);
      }
      const roadmap = 'Linear plans to release CSV export next month.';
      expect(
        draft([
          { original: ordinaryAvailability },
          { original: roadmap, sourceIndex: 0, excerpt: ordinaryAvailability },
        ]).heldFeatures?.[0]?.availability?.anchor
      ).toMatchObject({ sourceId: 'claim-1', excerpt: roadmap });
      const separateAudience = 'Workspace admins in Canada are the only eligible participants.';
      expect(
        draft([{ original: `${beta} ${separateAudience}`, excerpt: beta }]).heldFeatures?.[0]?.availability
      ).toMatchObject({ stage: 'LIMITED_BETA', anchor: { excerpt: `${beta} ${separateAudience}` } });
      expect(
        draft([{ original: `${ordinaryAvailability} ${invitation}`, excerpt: ordinaryAvailability }]).heldFeatures?.[0]
          ?.availability
      ).toMatchObject({ stage: 'REVIEW_REQUIRED', anchor: { excerpt: `${ordinaryAvailability} ${invitation}` } });
      const adjacentRestriction = 'It is restricted to five selected enterprise workspace administrators in Canada.';
      expect(
        draft([
          { original: scheduled },
          { original: `${releaseWithRestriction} ${adjacentRestriction}`, excerpt: releaseWithRestriction },
        ]).features
      ).toEqual([]);
      expect(
        draft([{ original: `${beta} ${adjacentRestriction}`, excerpt: beta }]).heldFeatures?.[0]?.availability
      ).toMatchObject({ stage: 'LIMITED_BETA', anchor: { excerpt: `${beta} ${adjacentRestriction}` } });
      const invitationBeforeBeta = [
        ordinaryAvailability,
        'Access is by invitation only.',
        'This feature is in private beta.',
        'Each workspace can export 500 rows a day.',
      ].join(' ');
      expect(
        draft([{ original: invitationBeforeBeta, excerpt: ordinaryAvailability }]).heldFeatures?.[0]?.availability
      ).toMatchObject({ stage: 'LIMITED_BETA', anchor: { excerpt: invitationBeforeBeta } });
      for (const qualifier of ['Use it by invitation only.', 'Access requires an invitation.']) {
        const original = [release, qualifier].join(' ');
        expect(draft([{ original, excerpt: release }]).heldFeatures?.[0]?.availability).toMatchObject({
          stage: 'REVIEW_REQUIRED',
          anchor: { excerpt: original },
        });
      }
      const adjacentBeta = 'This feature is in private beta.';
      const adjacentCap = 'Each workspace can export 500 rows a day.';
      const betaContext = [ordinaryAvailability, adjacentBeta, adjacentCap].join(' ');
      const truncatedBeta = draft([{ original: betaContext, excerpt: ordinaryAvailability }]);
      expect(truncatedBeta.features).toEqual([]);
      expect(truncatedBeta.heldFeatures?.[0]?.availability).toMatchObject({
        stage: 'LIMITED_BETA',
        anchor: { excerpt: betaContext },
      });
      const laterQualifier = [releaseWithRestriction, 'Exports use the same column names.', invitation].join(' ');
      const truncatedQualifier = draft([{ original: laterQualifier, excerpt: releaseWithRestriction }]);
      expect(truncatedQualifier.features).toEqual([]);
      expect(truncatedQualifier.heldFeatures?.[0]?.availability).toMatchObject({
        stage: 'REVIEW_REQUIRED',
        anchor: { excerpt: laterQualifier },
      });
      const capabilityRelease = 'Linear released CSV export with support for custom fields.';
      const uncutRestriction = 'Workspace access is limited to invited administrators.';
      const fullCapabilityRelease = [capabilityRelease, uncutRestriction].join(' ');
      const partialRestriction = draft([
        {
          original: fullCapabilityRelease,
          excerpt: capabilityRelease + ' Workspace access is limited',
        },
      ]);
      expect(partialRestriction.features).toEqual([]);
      expect(partialRestriction.heldFeatures?.[0]?.availability).toMatchObject({
        stage: 'REVIEW_REQUIRED',
        anchor: { excerpt: fullCapabilityRelease },
      });
      const differentFeature = 'Linear PDF export is in private beta for invited workspace admins.';
      expect(
        draft([{ original: [release, differentFeature].join(' '), excerpt: release }]).features[0]?.availability?.stage
      ).toBe('RELEASED');
      const unrelatedRelease = 'PDF export is generally available.';
      const explicitBeta = 'CSV export is in private beta for invited workspace admins.';
      const csvWithBeta = [releaseWithRestriction, unrelatedRelease, explicitBeta, adjacentCap].join(' ');
      const afterSibling = draft([{ original: csvWithBeta, excerpt: releaseWithRestriction }]);
      expect(afterSibling.features).toEqual([]);
      expect(afterSibling.heldFeatures?.[0]?.availability?.anchor.excerpt).toBe(csvWithBeta);
    });

    it('captures recorded beta audiences and usage limits across the passage', () => {
      const precedingScope = 'Only invited workspace admins in Canada can export up to 500 rows per day.';
      const capBeforeBeta = [precedingScope, beta].join(' ');
      expect(draft([{ original: capBeforeBeta, excerpt: beta }]).heldFeatures?.[0]?.availability?.anchor.excerpt).toBe(
        capBeforeBeta
      );
      const independentAudience = 'Only workspace admins in Canada can participate.';
      const independentCap = 'Access is capped at 500 rows per day.';
      const qualifiersBefore = [independentAudience, independentCap, beta].join(' ');
      expect(
        draft([{ original: qualifiersBefore, excerpt: beta }]).heldFeatures?.[0]?.availability?.anchor.excerpt
      ).toBe(qualifiersBefore);
      const alternativePassage = [separateBeta, independentCap].join(' ');
      const hiddenFromModel = draft([{ original: ordinaryAvailability, extraSnippets: [alternativePassage] }]);
      expect(hiddenFromModel.features).toEqual([]);
      expect(hiddenFromModel.heldFeatures?.[0]?.availability?.anchor.excerpt).toBe(alternativePassage);
      const audienceFirst = [independentAudience, 'Each workspace can export 500 rows per day.', beta].join(' ');
      expect(draft([{ original: audienceFirst, excerpt: beta }]).heldFeatures?.[0]?.availability?.anchor.excerpt).toBe(
        audienceFirst
      );
      const spacedAudience = [independentAudience, 'Exports list issue fields.', beta].join(' ');
      expect(draft([{ original: spacedAudience, excerpt: beta }]).heldFeatures?.[0]?.availability?.anchor.excerpt).toBe(
        spacedAudience
      );
      const reportedBeta = 'Linear opened a private beta for CSV export to workspace administrators in Canada.';
      expect(
        draft([{ original: ordinaryAvailability + ' ' + reportedBeta, excerpt: ordinaryAvailability }])
          .heldFeatures?.[0]?.availability?.stage
      ).toBe('LIMITED_BETA');
      const independentlySourcedBeta = draft([
        { original: ordinaryAvailability },
        { original: separateBeta, sourceIndex: 0, excerpt: ordinaryAvailability },
      ]);
      expect(independentlySourcedBeta.features).toEqual([]);
      expect(independentlySourcedBeta.heldFeatures?.[0]?.availability?.anchor).toMatchObject({
        sourceId: 'claim-1',
        excerpt: separateBeta,
      });
      const directCap = 'Exports are capped at 500 rows per day.';
      const priorCap = [directCap, beta].join(' ');
      expect(draft([{ original: priorCap, excerpt: beta }]).heldFeatures?.[0]?.availability?.anchor.excerpt).toBe(
        priorCap
      );
      const betaCohort = 'The cohort consists of Canadian workspace administrators.';
      const retentionLimit = 'Exports expire after seven days.';
      const betaDetails = [beta, betaCohort, retentionLimit].join(' ');
      const unrelatedCap = 'PDF exports are capped at 300 rows per day.';
      for (const original of [
        betaDetails,
        [betaDetails, unrelatedCap].join(' '),
        [betaDetails, 'PDF export supports signing.', unrelatedCap].join(' '),
      ]) {
        expect(draft([{ original, excerpt: beta }]).heldFeatures?.[0]?.availability?.anchor.excerpt).toBe(betaDetails);
      }
      for (const limit of [
        'A 500-row daily cap applies.',
        'CSV downloads are capped at 500 rows daily.',
        '한 번에 500행까지만 내보낼 수 있습니다.',
        '한 번에 최대 500행을 내보낼 수 있습니다.',
        'Each export is capped at 500 rows.',
        'A file may contain at most 500 rows.',
        'There is a limit of 500 rows per export.',
        'Use is capped at 500 rows per day.',
        'The output file cannot exceed 50 MB.',
        'No more than 500 rows may be exported each day.',
      ]) {
        const original = [beta, audience, limit].join(' ');
        expect(
          draft([{ original, excerpt: beta, availabilityHold: 'LIMITED_BETA' }]).heldFeatures?.[0]?.availability?.anchor
            .excerpt
        ).toBe(original);
      }
      const citedCapability = 'Linear CSV export lets you select columns.';
      const betaHeading = 'Linear CSV export: Private beta';
      expect(draft([{ original: citedCapability, title: betaHeading }]).heldFeatures?.[0]?.availability?.stage).toBe(
        'LIMITED_BETA'
      );
      const titledBetaBody = [citedCapability, audience, 'Each workspace can export 500 rows a day.'].join(' ');
      expect(
        draft([{ original: titledBetaBody, title: betaHeading, excerpt: betaHeading }]).heldFeatures?.[0]?.anchors
      ).toContainEqual({ sourceId: 'claim-0', productScope: 'TARGET', excerpt: titledBetaBody });
      const sameNamedBeta = 'Linear CSV export is in private beta for invited workspace admins.';
      for (const capability of [citedCapability, 'Linear CSV export is supported.']) {
        expect(
          draft([{ original: [capability, sameNamedBeta].join(' '), excerpt: capability }], false, translated)
            .heldFeatures?.[0]?.availability
        ).toMatchObject({ stage: 'LIMITED_BETA', anchor: { excerpt: expect.stringContaining(sameNamedBeta) } });
      }
      const eligibilityAndCap = [
        beta,
        'Access requires an invitation.',
        'Administrators in Canada are eligible.',
        'Each export is capped at 500 rows.',
      ].join(' ');
      expect(
        draft([{ original: eligibilityAndCap, excerpt: beta }]).heldFeatures?.[0]?.availability?.anchor.excerpt
      ).toBe(eligibilityAndCap);
      const qualifiedAdministrators = [
        beta,
        'Administrators based in Canada qualify.',
        'The per-workspace limit is 500 rows.',
      ].join(' ');
      expect(
        draft([{ original: qualifiedAdministrators, excerpt: beta }]).heldFeatures?.[0]?.availability?.anchor.excerpt
      ).toBe(qualifiedAdministrators);
      const canadianScope = [
        beta,
        'Canadian workspace administrators are eligible to participate.',
        'CSV exports can include at most 500 rows.',
      ].join(' ');
      expect(draft([{ original: canadianScope, excerpt: beta }]).heldFeatures?.[0]?.availability?.anchor.excerpt).toBe(
        canadianScope
      );
      const koreanBeta = 'Linear CSV export는 비공개 베타입니다。';
      const koreanAudience = '참여 대상은 초대받은 관리자입니다。';
      const noSpaceQuote = koreanBeta + koreanAudience;
      expect(
        draft([{ original: noSpaceQuote, excerpt: koreanBeta }]).heldFeatures?.[0]?.availability?.anchor.excerpt
      ).toBe(noSpaceQuote);
      const twoBetaSources = draft([{ original: beta }, { original: alternativePassage, excerpt: separateBeta }]);
      expect(twoBetaSources.heldFeatures?.[0]?.anchors).toContainEqual({
        sourceId: 'claim-1',
        excerpt: alternativePassage,
        productScope: 'TARGET',
      });
      for (const accessCap of [
        'You can export up to 500 rows per day.',
        'Beta users can export up to 500 rows per day.',
        '이 기능은 하루에 최대 500행까지 내보낼 수 있습니다.',
      ]) {
        const context = [beta, accessCap].join(' ');
        expect(draft([{ original: context, excerpt: beta }]).heldFeatures?.[0]?.availability?.anchor.excerpt).toBe(
          context
        );
      }
      const namedAfterFeature = 'CSV export in Linear remains in private beta for invited workspace admins.';
      expect(
        draft([
          { original: ordinaryAvailability },
          { original: namedAfterFeature, sourceIndex: 0, excerpt: ordinaryAvailability },
        ]).heldFeatures?.[0]?.availability?.anchor.excerpt
      ).toBe(namedAfterFeature);
      const rolloutBeta = 'This rollout is still a private beta for invited Canadian admins.';
      expect(
        draft([{ original: ordinaryAvailability + ' ' + rolloutBeta, excerpt: ordinaryAvailability }]).heldFeatures?.[0]
          ?.availability?.stage
      ).toBe('LIMITED_BETA');
      const unrelatedSubject = 'Linear PDF export supports signing.';
      expect(
        draft([
          { original: [ordinaryAvailability, unrelatedSubject, rolloutBeta].join(' '), excerpt: ordinaryAvailability },
        ]).features
      ).toHaveLength(1);
      const dailyCap = 'Beta exports must stay below 500 rows daily.';
      const dailyCapQuote = [beta, dailyCap].join(' ');
      expect(draft([{ original: dailyCapQuote, excerpt: beta }]).heldFeatures?.[0]?.availability?.anchor.excerpt).toBe(
        dailyCapQuote
      );
      for (const capQualifier of [
        'Limit: 500 rows per export.',
        'Available only to invited Canadian workspace admins, up to 500 rows per day.',
      ]) {
        const context = [beta, capQualifier].join(' ');
        expect(draft([{ original: context, excerpt: beta }]).heldFeatures?.[0]?.availability?.anchor.excerpt).toBe(
          context
        );
      }
      const dailyExportLimit = [beta, 'The daily export limit is 500 rows.'].join(' ');
      expect(
        draft([{ original: dailyExportLimit, excerpt: beta }]).heldFeatures?.[0]?.availability?.anchor.excerpt
      ).toBe(dailyExportLimit);
      for (const qualifier of [
        'The limit is 500 rows per export.',
        'Invited administrators in Canada can export 500 rows per day.',
      ]) {
        const original = [beta, qualifier].join(' ');
        expect(draft([{ original, excerpt: beta }]).heldFeatures?.[0]?.availability?.anchor.excerpt).toBe(original);
      }
      for (const qualifier of [
        'Initially, only invited workspace admins can use CSV export.',
        'The release is limited to 10% of workspaces.',
      ]) {
        const original = [release, qualifier].join(' ');
        expect(draft([{ original, excerpt: release }]).features).toEqual([]);
      }
      const roadmapSamePassage = 'Linear is targeting March 1, 2020 for CSV export.';
      expect(
        draft([{ original: [ordinaryAvailability, roadmapSamePassage].join(' '), excerpt: ordinaryAvailability }])
          .heldFeatures?.[0]?.availability?.stage
      ).toBe('PLANNED');
      for (const limit of ['The maximum export size is 500 rows.', 'Rows are limited to 500 per day.']) {
        const context = [beta, limit].join(' ');
        expect(draft([{ original: context, excerpt: beta }]).heldFeatures?.[0]?.availability?.anchor.excerpt).toBe(
          context
        );
      }
      const invitedContext = [beta, 'Invited Canadian administrators can participate.'].join(' ');
      expect(draft([{ original: invitedContext, excerpt: beta }]).heldFeatures?.[0]?.availability?.anchor.excerpt).toBe(
        invitedContext
      );
      for (const qualifier of [
        'Participants must be workspace admins based in Canada.',
        'Eligible users are workspace admins in Canada.',
      ]) {
        const combined = [beta, independentCap, qualifier].join(' ');
        expect(draft([{ original: combined, excerpt: beta }]).heldFeatures?.[0]?.availability?.anchor.excerpt).toBe(
          combined
        );
      }
    });

    it.each([
      'Limited beta: Linear CSV export for invited workspace admins',
      'Private beta for CSV export: invited workspace administrators only',
    ])('retains a beta audience named by a status-first source heading (%s)', title => {
      const original = 'Linear CSV export lets you export issue rows.';
      const result = draft([{ original, title }]);
      expect(result.features).toEqual([]);
      expect(result.heldFeatures?.[0]?.availability).toMatchObject({
        stage: 'LIMITED_BETA',
        anchor: { excerpt: title },
      });
    });

    it.each(['is capped at', 'supports up to'])('retains a beta cap from another excerpt (%s)', predicate => {
      const cap = `Linear CSV export ${predicate} 500 rows per day.`;
      const result = draft([{ original: cap, extraSnippets: [beta], excerpt: beta }]);
      const held = result.heldFeatures?.[0];
      expect(held?.availability?.stage).toBe('LIMITED_BETA');
      expect(held?.anchors).toEqual(expect.arrayContaining([expect.objectContaining({ excerpt: cap })]));
    });

    it('retains a named beta quota after an unrelated sentence in the cited snippet', () => {
      const cap = 'Linear CSV export is capped at 500 rows per day.';
      const original = `${beta} Linear Dashboards are available to everyone. ${cap}`;
      const result = draft([{ original, excerpt: beta }]);
      expect(result.heldFeatures?.[0]?.availability?.stage).toBe('LIMITED_BETA');
      expect(result.heldFeatures?.[0]?.anchors).toContainEqual(expect.objectContaining({ excerpt: cap }));
    });

    it.each(['All exports are capped at 500 rows per day.', 'You can export 500 rows/month.'])(
      'keeps an adjacent usage limit with the cited beta event (%s)',
      limit => {
        const original = `${beta} ${limit}`;
        const result = draft([{ original, excerpt: beta }]);
        expect(result.heldFeatures?.[0]?.availability).toMatchObject({
          stage: 'LIMITED_BETA',
          anchor: { excerpt: original },
        });
      }
    );

    it.each([
      ['Linear CSV export lets workspace admins export up to 500 rows in the private beta.', 'LIMITED_BETA'],
      ['Linear CSV export lets you download issue rows, launching next month.', 'PLANNED'],
    ])('holds a capability with an explicit trailing availability condition (%s)', (original, stage) => {
      const result = draft([{ original, summary: 'Download issue rows.' }]);
      expect(result.features).toEqual([]);
      expect(result.heldFeatures?.[0]?.availability).toMatchObject({ stage, anchor: { excerpt: original } });
    });

    it.each([
      'Signups are restricted to workspace administrators.',
      'Beta testing is restricted to invited workspace administrators.',
      'Beta invitations are restricted to workspace administrators.',
      'Invites are restricted to workspace owners.',
      'Beta participation is restricted to invited workspace administrators.',
      'Invitations are sent to workspace owners only.',
      'Enrollment is restricted to workspace owners.',
      'An invitation is required for workspace administrators.',
      'Canadian workspace admins may participate and export up to 500 rows per day.',
    ])('keeps the beta audience and its following limit with a clipped citation (%s)', access => {
      const original = [beta, access, 'The daily limit is 500 rows per workspace.'].join(' ');
      const result = draft([{ original, excerpt: beta }]);
      expect(result.heldFeatures?.[0]?.availability).toMatchObject({
        stage: 'LIMITED_BETA',
        anchor: { excerpt: original },
      });
    });

    it('retains beta details from another quote on the same titled release page', () => {
      const title = 'Linear CSV export: Private beta';
      const limit = audience + ' Each workspace can export up to 500 rows per day.';
      const result = draft([{ original: beta, title, extraSnippets: [limit] }]);
      expect(result.heldFeatures?.[0]?.anchors).toContainEqual(expect.objectContaining({ excerpt: limit }));
    });

    it('holds a claimed rollout that still restricts beta invites', () => {
      const original = `${release} Invites are restricted to workspace owners.`;
      const result = draft([{ original: scheduled }, { original, excerpt: release }]);
      expect(result.features).toEqual([]);
      expect(result.heldFeatures?.[0]?.anchors).toContainEqual(expect.objectContaining({ excerpt: original }));
    });

    it('keeps a quota stated per organization in the invited beta cohort', () => {
      const excerpt = 'Linear CSV export entered private beta for invited organizations.';
      const original = excerpt + ' Each organization can export up to 500 rows per day.';
      expect(draft([{ original, excerpt }]).heldFeatures?.[0]?.availability).toMatchObject({
        stage: 'LIMITED_BETA',
        anchor: { excerpt: original },
      });
    });

    it.each(['Uploads are capped at 10 MB per file.', 'Each file cannot exceed 10 MB.'])(
      'retains an upload limit that applies to the cited beta (%s)',
      limit => {
        const excerpt = 'Linear File uploads are in private beta for invited workspace admins.';
        const original = excerpt + ' ' + limit;
        const result = draft([{ original, excerpt }], false, 'File uploads');
        expect(result.heldFeatures?.[0]?.availability).toMatchObject({
          stage: 'LIMITED_BETA',
          anchor: { excerpt: original },
        });
      }
    );

    it('reconciles held events and formal launches across citations', () => {
      const precedingBeta = [separateBeta, ordinaryAvailability].join(' ');
      expect(
        draft([{ original: precedingBeta, excerpt: ordinaryAvailability }]).heldFeatures?.[0]?.availability?.stage
      ).toBe('LIMITED_BETA');
      const hintedBetaBefore = 'Linear offers this private beta to invited administrators.';
      const featureClaim = 'Linear CSV export lets you select columns.';
      expect(
        draft([
          { original: [hintedBetaBefore, featureClaim].join(' '), excerpt: featureClaim },
          { original: hintedBetaBefore, scope: true, sourceIndex: 0, availabilityHold: 'LIMITED_BETA' },
        ]).heldFeatures?.[0]?.availability?.stage
      ).toBe('LIMITED_BETA');
      const limitedLater =
        'On 2020-05-01, Linear CSV export entered a private beta for invited Canadian workspace admins.';
      const conflictingProposalRows = draft([{ original: release }, { original: limitedLater }], true);
      expect(conflictingProposalRows.features).toEqual([]);
      expect(conflictingProposalRows.heldFeatures).toHaveLength(1);
      expect(conflictingProposalRows.heldFeatures?.[0]?.anchors.map(anchor => anchor.excerpt)).toEqual([
        release,
        limitedLater,
      ]);
      const capFromAnotherRow = 'Linear CSV export is capped at 500 rows per day.';
      const duplicateScope = draft(
        [
          { original: limitedLater },
          { original: ordinaryAvailability, proposalIndex: 1 },
          { original: capFromAnotherRow, scope: true, proposalIndex: 1 },
        ],
        true
      );
      expect(duplicateScope.features).toEqual([]);
      expect(duplicateScope.heldFeatures?.[0]?.scopeAnchors).toContainEqual({
        sourceId: 'claim-2',
        excerpt: capFromAnotherRow,
        productScope: 'TARGET',
      });
      const laterSeparateRelease = draft([{ original: scheduled }, { original: release }], true);
      expect(laterSeparateRelease.heldFeatures).toBeUndefined();
      expect(laterSeparateRelease.features).toHaveLength(1);
      expect(laterSeparateRelease.features[0]?.summary).toBe(release);
      const launchOnForecastDate = 'On March 1, 2020, Linear officially released CSV export.';
      expect(
        draft([{ original: scheduled }, { original: launchOnForecastDate }]).features[0]?.availability?.stage
      ).toBe('RELEASED');
      const access = 'Only workspace administrators in Canada can use CSV export.';
      const cap = 'Exports are capped at 500 rows per day.';
      expect(
        draft([{ original: `${beta} ${access} ${cap}`, excerpt: beta }]).heldFeatures?.[0]?.availability?.anchor.excerpt
      ).toBe(`${beta} ${access} ${cap}`);
      expect(
        draft([
          { original: scheduled },
          { original: `${releaseWithRestriction} ${access}`, excerpt: releaseWithRestriction },
        ]).features
      ).toEqual([]);
      const hintedAudience = 'Workspace admins in Canada are the only eligible participants.';
      const heldWithSecondaryEvidence = draft([
        { original: `${releaseWithRestriction} ${hintedAudience}`, excerpt: releaseWithRestriction },
        { original: hintedAudience, scope: true, availabilityHold: 'REVIEW_REQUIRED', sourceIndex: 0 },
      ]);
      expect(heldWithSecondaryEvidence.features).toEqual([]);
      const graduation = 'On April 2, 2020, Linear released CSV export out of beta.';
      for (const original of [
        'Linear CSV export entered private beta on May 1, 2020 for invited workspace admins.',
        'Linear CSV export entered private beta in May 2020 for invited workspace admins.',
      ]) {
        expect(draft([{ original: graduation }, { original }]).heldFeatures?.[0]?.availability?.anchor.excerpt).toBe(
          original
        );
      }
      const sameDayBeta = 'On April 2, 2020, Linear CSV export entered private beta.';
      const sameDayPassage = [sameDayBeta, graduation].join(' ');
      expect(
        draft([
          { original: sameDayPassage, excerpt: sameDayBeta },
          { original: graduation, sourceIndex: 0 },
        ]).features[0]?.availability?.stage
      ).toBe('RELEASED');
      const initialBeta = 'Linear CSV export entered private beta.';
      expect(
        draft([
          { original: `${initialBeta} ${graduation}`, excerpt: initialBeta },
          { original: graduation, sourceIndex: 0 },
        ]).features[0]?.availability?.stage
      ).toBe('RELEASED');
      const retrospective =
        'Linear CSV export was in private beta, but Linear CSV export is now generally available to all customers.';
      expect(draft([{ original: retrospective }]).features[0]?.availability?.stage).toBe('RELEASED');
      const noDateGraduation = 'Linear released CSV export out of beta.';
      for (const outOfBeta of [graduation, noDateGraduation]) {
        expect(draft([{ original: initialBeta }, { original: outOfBeta }]).features).toEqual([]);
      }
      expect(
        draft([
          { original: `${beta} ${noDateGraduation}`, excerpt: beta },
          { original: noDateGraduation, sourceIndex: 0 },
        ]).features[0]?.availability?.stage
      ).toBe('RELEASED');
      const ongoingBeta = 'Linear CSV export remains in private beta for invited administrators.';
      const conflictingUndated = draft([{ original: ongoingBeta }, { original: noDateGraduation }]);
      expect(conflictingUndated.features).toEqual([]);
      expect(conflictingUndated.heldFeatures?.[0]?.availability?.stage).toBe('LIMITED_BETA');
      const returnToBeta = 'Linear CSV export has since returned to private beta for invited workspace admins.';
      expect(
        draft([
          { original: noDateGraduation, extraSnippets: [returnToBeta] },
          { original: returnToBeta, sourceIndex: 0 },
        ]).features
      ).toEqual([]);
      const quotedRestrictionDate = 'Only workspace admins who joined before January 1, 2019 can participate.';
      expect(
        draft([{ original: release }, { original: `${initialBeta} ${quotedRestrictionDate}`, excerpt: initialBeta }])
          .features
      ).toEqual([]);
      const externalHold =
        'On May 3, 2020, Linear CSV export remains in private beta and is not available to general users.';
      expect(draft([{ original: release }, { original: externalHold, external: true }]).features).toEqual([]);
      const proof = 'On April 2, 2020, Linear CSV export is generally available to all customers.';
      expect(
        draft(
          [
            { original: scheduled, proposalIndex: 0 },
            { original: 'CSV export is generally available to all customers.', sourceIndex: 2, proposalIndex: 0 },
            { original: proof, proposalIndex: 1 },
          ],
          true
        ).features[0]?.summary
      ).toBe(proof);
      const launchInForecast = 'On March 15, 2020, Linear released CSV export after the announcement.';
      expect(draft([{ original: upcoming }, { original: launchInForecast }]).features[0]?.availability?.stage).toBe(
        'RELEASED'
      );
      const sameDayForecast = 'On March 15, 2020, Linear announced the launch date for CSV export.';
      expect(
        draft([{ original: sameDayForecast }, { original: launchInForecast }]).features[0]?.availability?.stage
      ).toBe('RELEASED');
      const releaseTitle = 'Linear CSV export is generally available';
      const bodyDate = 'On April 2, 2020, ' + releaseTitle + ' to all customers.';
      expect(
        draft([{ original: beta }, { original: bodyDate, excerpt: releaseTitle, title: releaseTitle }]).features[0]
          ?.availability?.anchor.excerpt
      ).toBe(bodyDate);
      const datedEvidence = draft([
        { original: beta },
        { original: bodyDate, excerpt: releaseTitle, title: releaseTitle },
      ]);
      expect(datedEvidence.features[0]?.anchors).toContainEqual({
        sourceId: 'claim-1',
        excerpt: bodyDate,
        productScope: 'TARGET',
      });
      const intermediateRelease = 'On April 3, 2020, Linear officially released CSV export on iOS.';
      const restoredBeta = 'On May 1, 2020, Linear CSV export returned to private beta for invited admins.';
      const mixedPassage = [release, intermediateRelease, restoredBeta].join(' ');
      expect(
        draft([{ original: mixedPassage, excerpt: release }]).heldFeatures?.[0]?.availability?.anchor.excerpt
      ).toBe(restoredBeta);
      const earlierThanForecast = 'On February 2, 2020, Linear launched CSV export.';
      expect(
        draft([{ original: postAndTargetDate }, { original: earlierThanForecast }]).features[0]?.availability
      ).toMatchObject({ stage: 'RELEASED', anchor: { excerpt: earlierThanForecast } });
      for (const original of [
        release,
        'On April 2, 2020, Linear announced the general availability of CSV export.',
        "Linear's CSV export has been generally available since April 2, 2020.",
        'On April 2, 2020, Linear CSV export became generally available to all customers.',
        'On April 2, 2020, Linear released CSV export with support for custom fields.',
        'Linear CSV export was released to all customers on April 2, 2020.',
        'Linear는 2020년 4월 2일에 CSV export를 정식 출시했습니다.',
        'On April 2, 2020, Linear made CSV export generally available to all customers.',
        '2020-04-02: Linear officially released CSV export to all customers.',
        'In April 2020, Linear officially released CSV export to all customers.',
        'Linear CSV export became generally available to all customers in April 2020.',
        'Linear CSV export became generally available on April 2, 2020.',
        'On April 2, 2020, after the private beta, Linear CSV export became generally available to all customers.',
        'On April 2, 2020, Linear released CSV export to all of its customers.',
        'On April 2, 2020, Linear launched CSV export for everyone.',
        'On Apr. 2, 2020, Linear released CSV export to all customers.',
        'On April 2, 2020, Linear announced that CSV export is now generally available to all customers.',
        'On April 2, 2020, CSV export is now generally available on Linear for all customers.',
        'On April 2, 2020, Linear rolled out CSV export to all customers.',
        'On April 2, 2020, Linear shipped CSV export to all customers.',
        'On April 2, 2020, Linear CSV export became available to everyone.',
        'On 2 April 2020, Linear released CSV export to all customers.',
        'On April 2, 2020, Linear officially launched its CSV export feature.',
        'On April 2, 2020, CSV export is generally available in Linear for all customers.',
      ]) {
        const released = draft([
          { original: postAndTargetDate },
          limited,
          { original: 'Calendar CSV export is in private beta.', otherProduct: true },
          { original },
        ]);
        expect(released.heldFeatures).toBeUndefined();
        expect(released.features[0]?.availability).toMatchObject({ stage: 'RELEASED', anchor: { excerpt: original } });
      }
    });
  });

  it('keeps a single-segment requested product bound despite a sibling name in generic docs', () => {
    const official = 'https://suite.example/alpha';
    const product = 'Beta';
    const identity = 'Beta is a collaborative workspace.';
    const beta = 'On March 1, 2020, Alpha CSV export entered private beta.';
    const release = 'On April 2, 2020, Beta launched CSV export to all customers.';
    const raw = llmPayload();
    const result = ProductResearchService.buildDraftValidator({
      raw: {
        ...raw,
        name: product,
        nameAnchors: [{ sourceId: 's1', excerpt: identity }],
        summary: null,
        features: [
          {
            ...raw.features[0]!,
            name: 'CSV export',
            summary: 'Export rows to CSV.',
            anchors: [{ sourceId: 'release', excerpt: release, productNames: [product] }],
          },
        ],
      },
      originalUrl: official,
      sources: [
        source({
          url: 'https://suite.example/docs/about',
          title: 'Beta product introduction',
          hostname: 'suite.example',
          snippet: identity,
        }),
        source({ id: 'beta', url: 'https://suite.example/docs/alpha', hostname: 'suite.example', snippet: beta }),
        source({
          id: 'release',
          url: 'https://suite.example/changelog/april',
          hostname: 'suite.example',
          snippet: release,
        }),
      ],
      categories: [],
      model: 'test',
      promptVersion: 'research-v6',
    });
    expect(result.features).toEqual([]);
    expect(result.heldFeatures?.[0]?.availability?.anchor.excerpt).toBe(beta);
  });

  it('binds a brand name to its marketing hostname using first-party documentation', () => {
    const originalUrl = 'https://useacme.com/';
    const identity = 'Acme is an issue tracker.';
    const forecast = 'Acme CSV export launches on March 1, 2020.';
    const release = 'On April 2, 2020, Acme released CSV export to all customers.';
    const payload = llmPayload();
    const result = ProductResearchService.buildDraftValidator({
      raw: {
        ...payload,
        name: 'Acme',
        nameAnchors: [{ sourceId: 's1', excerpt: identity }],
        summary: null,
        features: [
          {
            ...payload.features[0],
            name: 'CSV export',
            summary: 'Export issues to CSV.',
            anchors: [
              { sourceId: 'forecast', excerpt: forecast, productNames: ['Acme'] },
              { sourceId: 'release', excerpt: release, productNames: ['Acme'] },
            ],
          },
        ],
      },
      originalUrl,
      sources: [
        source({
          url: originalUrl + 'docs/overview',
          hostname: 'useacme.com',
          title: 'Acme documentation',
          snippet: identity,
        }),
        source({ id: 'forecast', url: originalUrl + 'changelog/1', hostname: 'useacme.com', snippet: forecast }),
        source({ id: 'release', url: originalUrl + 'changelog/2', hostname: 'useacme.com', snippet: release }),
      ],
      categories: [],
      model: 'test',
      promptVersion: 'research-v6',
    });
    expect(result.features[0]?.availability).toMatchObject({
      stage: 'RELEASED',
      anchor: { sourceId: 'release', excerpt: release, productScope: 'TARGET' },
    });
  });

  it('uses an official About page to bind a local-script name to its transliterated root', () => {
    const originalUrl = 'https://toss.im/';
    const identity = '토스는 금융 서비스입니다.';
    const beta = '2020년 3월 1일, 토스 송금 기능은 비공개 베타입니다.';
    const release = '토스는 2020년 4월 2일에 송금 기능을 정식 출시했습니다.';
    const raw = llmPayload();
    const result = ProductResearchService.buildDraftValidator({
      raw: {
        ...raw,
        name: '토스',
        nameAnchors: [{ sourceId: 's1', excerpt: identity }],
        summary: null,
        features: [
          {
            ...raw.features[0]!,
            name: '송금',
            summary: '계좌로 송금할 수 있습니다.',
            anchors: [
              { sourceId: 'beta', excerpt: beta, productNames: ['토스'] },
              { sourceId: 'release', excerpt: release, productNames: ['토스'] },
            ],
          },
        ],
      },
      originalUrl,
      sources: [
        source({ url: originalUrl + 'about', hostname: 'toss.im', title: '토스 서비스 소개', snippet: identity }),
        source({ id: 'beta', url: originalUrl + 'history/1', hostname: 'toss.im', snippet: beta }),
        source({ id: 'release', url: originalUrl + 'history/2', hostname: 'toss.im', snippet: release }),
      ],
      categories: [],
      model: 'test',
      promptVersion: 'research-v6',
    });
    expect(result.features[0]?.availability).toMatchObject({
      stage: 'RELEASED',
      anchor: { sourceId: 'release', excerpt: release },
    });
  });

  it('retains comparisons naming the local brand when the canonical URL uses a different script', () => {
    const originalUrl = 'https://toss.im/';
    const identity = '토스는 금융 서비스입니다.';
    const free = '토스는 Business 플랜에서 송금 기능을 무료로 제공합니다.';
    const paid = '토스는 Business 플랜에서 송금 기능을 무료로 제공하지 않습니다.';
    const quoted = (sourceId: string, excerpt: string) => ({ sourceId, excerpt, productNames: ['토스'] });
    const anchor = quoted('free', free);
    const raw = llmPayload();
    const result = ProductResearchService.buildDraftValidator({
      raw: {
        ...raw,
        name: '토스',
        nameAnchors: [{ sourceId: 's1', excerpt: identity }],
        summary: null,
        features: [
          {
            ...raw.features[0]!,
            name: '송금 기능',
            summary: '계좌로 송금할 수 있습니다.',
            anchors: [anchor],
            sourceComparisons: [{ kind: 'CONFLICT', anchors: [anchor, quoted('paid', paid)] }],
          },
        ],
      },
      originalUrl,
      sources: [
        source({ url: originalUrl + 'about', hostname: 'toss.im', title: '토스 서비스 소개', snippet: identity }),
        source({ id: 'free', url: originalUrl + 'transfer', hostname: 'toss.im', snippet: free }),
        source({ id: 'paid', url: originalUrl + 'pricing', hostname: 'toss.im', snippet: paid }),
      ],
      categories: [],
      model: 'test',
      promptVersion: 'research-v6',
    });
    expect(result.features[0]?.sourceComparisons).toMatchObject([{ anchors: [{ excerpt: free }, { excerpt: paid }] }]);
  });

  it.each(['www.figma.com', 'figma.com'])(
    '검증된 제품 별칭에 근거한 예고와 후속 출시를 같은 기능으로 검토한다 (%s)',
    host => {
      const url = 'https://www.figma.com/products/figjam/';
      const forecast = 'FigJam CSV export launches on March 1, 2020.';
      const released = 'On April 2, 2020, FigJam released CSV export to all customers.';
      const sources = [
        source({ url, hostname: 'www.figma.com', snippet: 'Figma FigJam는 이슈 트래킹 도구입니다' }),
        source({ id: 's2', url: url + 'changelog/1', hostname: 'www.figma.com', snippet: forecast }),
        source({ id: 's3', url: url + 'changelog/2', hostname: 'www.figma.com', snippet: released }),
      ];
      const payload = llmPayload();
      const draft = ProductResearchService.buildDraftValidator({
        raw: {
          ...payload,
          name: 'Figma FigJam',
          suggestedSlug: 'figjam',
          nameAnchors: [{ sourceId: 's1', excerpt: 'Figma FigJam는 이슈' }],
          features: [
            {
              name: 'CSV export',
              summary: 'Exports rows to CSV.',
              emoji: '✨',
              anchors: [
                { sourceId: 's2', excerpt: forecast, productNames: ['FigJam'], availabilityHold: null },
                { sourceId: 's3', excerpt: released, productNames: ['FigJam'], availabilityHold: null },
              ],
              scopeAnchors: [],
              sourceComparisons: [],
            },
          ],
        },
        originalUrl: `https://${host}/products/figjam/`,
        sources,
        categories: [],
        model: 'test',
        promptVersion: 'research-v6',
      });
      expect(draft.heldFeatures).toBeUndefined();
      expect(draft.features[0]?.availability).toMatchObject({
        stage: 'RELEASED',
        anchor: { sourceId: 's3', excerpt: released },
      });
    }
  );

  it.each([
    ['products/linear/', 'products/linear/', 'Linear is an issue tracker.'],
    ['products/linear/', 'products/linear-calendar/', 'Linear Calendar is a scheduling product.'],
    ['products/linear/', 'docs/calendar/overview', 'Linear Calendar is a scheduling product.'],
    ['products/linear/', 'products/linear/', 'Linear Calendar is a separate scheduling product.'],
    ['', 'products/linear-calendar/', 'Linear Calendar is a scheduling product.'],
    ['', 'calendar/overview', 'Linear Calendar is a scheduling product.'],
  ])('별도 제품의 출시로 대상 제품의 베타를 해제하지 않는다 (%s, %s)', (inputPath, identityPath, identity) => {
    const host = 'https://linear.app/';
    const url = host + inputPath;
    const beta = 'On March 1, 2020, Linear CSV export entered private beta for invited workspace admins.';
    const siblingRelease = 'On April 2, 2020, Linear Calendar released CSV export to all customers.';
    const draft = ProductResearchService.buildDraftValidator({
      raw: {
        ...llmPayload(),
        name: 'Linear Calendar',
        nameAnchors: [{ sourceId: 's1', excerpt: identity }],
        summary: null,
        summaryAnchors: [],
        features: [
          {
            name: 'CSV export',
            summary: 'Exports rows to CSV.',
            anchors: [
              { sourceId: 's2', excerpt: beta, productNames: ['Linear'], availabilityHold: 'LIMITED_BETA' },
              { sourceId: 's3', excerpt: siblingRelease, productNames: ['Linear Calendar'], availabilityHold: null },
            ],
            scopeAnchors: [],
            sourceComparisons: [],
          },
        ],
      },
      originalUrl: url,
      sources: [
        source({ url: host + identityPath, snippet: identity }),
        source({ id: 's2', url: url + 'changelog/1', snippet: beta }),
        source({ id: 's3', url: host + 'products/linear-calendar/changelog/2', snippet: siblingRelease }),
      ],
      categories: [],
      model: 'test',
      promptVersion: 'research-v6',
    });
    expect(draft.features).toEqual([]);
    expect(draft.heldFeatures?.[0]?.availability?.stage).toBe('LIMITED_BETA');
  });

  it.each([
    {
      path: 'target-owner/board',
      releasePath: 'target-owner/board',
      hasForecast: true,
      hasOtherBeta: false,
      eligible: true,
    },
    {
      path: 'target-owner/board',
      releasePath: 'other-owner/board',
      hasForecast: true,
      hasOtherBeta: false,
      eligible: false,
    },
    {
      path: 'target-owner/board',
      releasePath: 'other-owner/board',
      hasForecast: false,
      hasOtherBeta: false,
      eligible: false,
    },
    {
      path: 'target-owner/board',
      releasePath: 'target-owner/board',
      hasForecast: true,
      hasOtherBeta: true,
      eligible: true,
    },
    { path: 'board', releasePath: 'other-owner/board', hasForecast: true, hasOtherBeta: false, eligible: false },
    { path: 'board', releasePath: 'board', hasForecast: true, hasOtherBeta: false, eligible: true },
    {
      path: 'board',
      identitySuffix: '/about',
      releasePath: 'other-owner/board',
      hasForecast: true,
      hasOtherBeta: false,
      eligible: false,
    },
    {
      path: 'board',
      identityTitle: 'Welcome to Board',
      releasePath: 'other-owner/board',
      hasForecast: true,
      hasOtherBeta: false,
      eligible: false,
    },
    {
      path: 'products/board',
      releasePath: 'other-owner/board',
      hasForecast: true,
      hasOtherBeta: false,
      eligible: false,
    },
    { path: 'products/board', releasePath: 'products/board', hasForecast: true, hasOtherBeta: false, eligible: true },
    {
      repositoryHost: 'https://github.com/',
      path: 'target-owner/board',
      releasePath: 'target-owner/board',
      releaseSuffix: '/issues/42',
      hasForecast: true,
      hasOtherBeta: false,
      eligible: false,
    },
    {
      repositoryHost: 'https://github.com/',
      path: 'target-owner/board',
      releasePath: 'target-owner/board',
      releaseSuffix: '/wiki/Releases',
      hasForecast: true,
      hasOtherBeta: false,
      eligible: false,
    },
    {
      repositoryHost: 'https://github.com/',
      path: 'target-owner/board',
      releasePath: 'target-owner/board',
      releaseSuffix: '/releases/tag/v1',
      hasForecast: true,
      hasOtherBeta: false,
      eligible: true,
    },
    {
      repositoryHost: 'https://github.com/',
      path: 'Target-Owner/Board/blob/main/README.md',
      releasePath: 'target-owner/board',
      releaseSuffix: '/releases/tag/v1',
      hasForecast: true,
      hasOtherBeta: true,
      eligible: true,
    },
    {
      repositoryHost: 'https://github.com/',
      path: 'Target-Owner/Board/blob/main/README.md',
      identityPath: 'target-owner/board',
      releasePath: 'target-owner/board',
      releaseSuffix: '/releases/tag/v1',
      hasForecast: true,
      hasOtherBeta: false,
      eligible: true,
    },
    {
      repositoryHost: 'https://github.com/',
      path: 'Target-Owner/Board-App/blob/main/README.md',
      identityPath: 'target-owner/board-app',
      releasePath: 'target-owner/board-app',
      releaseSuffix: '/releases/tag/v1',
      hasForecast: true,
      hasOtherBeta: false,
      eligible: true,
    },
    {
      repositoryHost: 'https://github.com/',
      path: 'target-owner/board',
      releasePath: 'target-owner/board',
      releaseSuffix: '/compare',
      hasForecast: true,
      hasOtherBeta: false,
      eligible: false,
    },
    ...['HEAD', 'main'].map(ref => ({
      repositoryHost: 'https://github.com/',
      path: 'target-owner/board',
      releasePath: 'target-owner/board',
      releaseSuffix: `/blob/${ref}/CHANGELOG.md`,
      hasForecast: true,
      hasOtherBeta: false,
      eligible: true,
    })),
    {
      repositoryHost: 'https://github.com/',
      path: 'Target-Owner/Board/blob/main/README.md',
      releasePath: 'target-owner/board-fork',
      releaseSuffix: '/releases/tag/v1',
      hasForecast: true,
      hasOtherBeta: false,
      eligible: false,
    },
  ])(
    '공용 호스트에서 요청한 소유 경로의 출시 근거를 사용한다 ($path, $releasePath, $hasForecast, $hasOtherBeta)',
    ({
      path,
      identityPath,
      identitySuffix,
      identityTitle,
      releasePath,
      releaseSuffix,
      repositoryHost,
      hasForecast,
      hasOtherBeta,
      eligible,
    }) => {
      const host = repositoryHost ?? 'https://suite.example/';
      const originalUrl = host + path;
      const identity = 'Board is a project tracker.';
      const planned = 'On January 2, 2020, Board announced CSV export for release in March 2020.';
      const release = 'On April 2, 2020, Board released CSV export to all customers.';
      const otherBeta = 'On May 1, 2020, Board CSV export returned to private beta.';
      const result = ProductResearchService.buildDraftValidator({
        raw: {
          ...llmPayload(),
          name: 'Board',
          nameAnchors: [{ sourceId: 's1', excerpt: identity }],
          summary: null,
          summaryAnchors: [],
          features: [
            {
              name: 'CSV export',
              summary: 'Exports rows to CSV.',
              anchors: [
                ...(hasForecast
                  ? [{ sourceId: 's2', excerpt: planned, productNames: ['Board'], availabilityHold: 'PLANNED' }]
                  : []),
                { sourceId: 's3', excerpt: release, productNames: ['Board'], availabilityHold: null },
              ],
              scopeAnchors: [],
              sourceComparisons: [],
            },
          ],
        },
        originalUrl,
        sources: [
          source({
            url: identityPath ? host + identityPath : originalUrl + (identitySuffix ?? ''),
            snippet: identity,
            title: identityTitle ?? 'Board project tracker',
          }),
          ...(hasForecast ? [source({ id: 's2', url: originalUrl + '/plans', snippet: planned })] : []),
          source({ id: 's3', url: host + releasePath + (releaseSuffix ?? '/releases'), snippet: release }),
          ...(hasOtherBeta
            ? [source({ id: 's4', url: host + 'other-owner/board/changelog', snippet: otherBeta })]
            : []),
        ].map(item => ({ ...item, hostname: new URL(item.url).hostname })),
        categories: [],
        model: 'test',
        promptVersion: 'research-v6',
      });
      if (eligible) {
        expect(result.features[0]?.availability).toMatchObject({ stage: 'RELEASED', anchor: { excerpt: release } });
      } else {
        expect(result.features).toEqual([]);
        expect(result.heldFeatures?.[0]?.availability?.stage).toBe(hasForecast ? 'PLANNED' : 'REVIEW_REQUIRED');
      }
    }
  );

  it.each([
    ['/external-owner/project/wiki/Releases', false],
    ['/external-owner/project', false],
    ['/github/roadmap/issues/42', false],
    ['/github/roadmap/releases/tag/current', true],
    ['/features/issues', true],
  ])('공용 GitHub 호스트의 제품 출시에는 공식 출판 경로를 사용한다 (%s)', (path, eligible) => {
    const originalUrl = 'https://github.com/';
    const identity = 'GitHub is a software development platform.';
    const planned = 'On January 2, 2020, GitHub announced CSV export for release in March 2020.';
    const release = 'On April 2, 2020, GitHub released CSV export to all customers.';
    const result = ProductResearchService.buildDraftValidator({
      raw: {
        ...llmPayload(),
        name: 'GitHub',
        nameAnchors: [{ sourceId: 's1', excerpt: identity }],
        summary: null,
        summaryAnchors: [],
        features: [
          {
            name: 'CSV export',
            summary: 'Export rows to CSV.',
            anchors: [
              { sourceId: 's2', excerpt: planned, productNames: ['GitHub'] },
              { sourceId: 's3', excerpt: release, productNames: ['GitHub'] },
            ],
            scopeAnchors: [],
            sourceComparisons: [],
          },
        ],
      },
      originalUrl,
      sources: [
        source({ id: 's1', url: originalUrl, title: 'GitHub', snippet: identity }),
        source({ id: 's2', url: 'https://github.com/features', snippet: planned }),
        source({ id: 's3', url: new URL(path, originalUrl).href, snippet: release }),
      ].map(item => ({ ...item, hostname: 'github.com' })),
      categories: [],
      model: 'test',
      promptVersion: 'research-v6',
    });
    if (eligible) expect(result.features[0]?.availability?.stage).toBe('RELEASED');
    else {
      expect(result.features).toEqual([]);
      expect(result.heldFeatures?.[0]?.availability?.stage).toBe('PLANNED');
    }
  });

  it.each([
    ['Suite Board', '/board', '/about'],
    ['Board Classic', '/products/board', ''],
  ])('요청한 제품의 소개에 명시된 제품 이름으로 출처를 비교한다 (%s)', (name, path, identityPath) => {
    const originalUrl = 'https://suite.example' + path;
    const identity = name + ' is a project tracker.';
    const first = name + ' offers free CSV export.';
    const second = name + ' does not offer free CSV export.';
    const firstAnchor = { sourceId: 's2', excerpt: first, productNames: [name] };
    const result = ProductResearchService.buildDraftValidator({
      raw: {
        ...llmPayload(),
        name,
        nameAnchors: [{ sourceId: 's1', excerpt: identity }],
        summary: null,
        summaryAnchors: [],
        features: [
          {
            name: 'CSV export',
            summary: 'Exports rows to CSV.',
            anchors: [firstAnchor],
            scopeAnchors: [],
            sourceComparisons: [
              {
                kind: 'CONFLICT',
                featurePhrase: 'CSV export',
                anchors: [firstAnchor, { sourceId: 's3', excerpt: second, productNames: [name] }],
              },
            ],
          },
        ],
      },
      originalUrl,
      sources: [
        source({ url: originalUrl + identityPath, snippet: identity, title: name }),
        source({ id: 's2', url: originalUrl + '/pricing', snippet: first }),
        source({ id: 's3', url: originalUrl + '/faq', snippet: second }),
      ].map(item => ({ ...item, hostname: 'suite.example' })),
      categories: [],
      model: 'test',
      promptVersion: 'research-v6',
    });
    expect(result.features[0]?.sourceComparisons?.[0]?.anchors).toEqual([
      { sourceId: 's2', excerpt: first, productScope: 'TARGET' },
      { sourceId: 's3', excerpt: second, productScope: 'TARGET' },
    ]);
  });

  it.each(['full', 'clipped', 'continuation'])(
    '제품 경로의 소개가 별도 제품이라고 밝히면 두 제품의 출시 이력을 합치지 않는다 (%s)',
    citation => {
      const originalUrl = 'https://suite.example/products/board/';
      const identityName = 'Suite Board for Business';
      const identity = identityName + ' is a separate scheduling application.';
      const beta = 'On March 1, 2020, Board CSV export entered private beta.';
      const release = 'On April 2, 2020, Suite Board for Business released CSV export to all customers.';
      const result = ProductResearchService.buildDraftValidator({
        raw: {
          ...llmPayload(),
          name: identityName,
          nameAnchors: [{ sourceId: 's1', excerpt: citation === 'full' ? identity : identityName }],
          summary: null,
          summaryAnchors: [],
          features: [
            {
              name: 'CSV export',
              summary: 'Exports rows to CSV.',
              anchors: [
                { sourceId: 's2', excerpt: beta, productNames: ['Board'], availabilityHold: 'LIMITED_BETA' },
                { sourceId: 's3', excerpt: release, productNames: [identityName], availabilityHold: null },
              ],
              scopeAnchors: [],
              sourceComparisons: [],
            },
          ],
        },
        originalUrl,
        sources: [
          source({
            url: originalUrl,
            snippet:
              citation === 'continuation' ? identityName + '. It is a separate scheduling application.' : identity,
            title: identityName,
          }),
          source({ id: 's2', url: originalUrl + 'changelog/1', snippet: beta }),
          source({ id: 's3', url: 'https://suite.example/changelog/2', snippet: release }),
        ].map(item => ({ ...item, hostname: 'suite.example' })),
        categories: [],
        model: 'test',
        promptVersion: 'research-v6',
      });
      expect(result.features).toEqual([]);
      expect(result.heldFeatures?.[0]?.availability?.stage).toBe('LIMITED_BETA');
    }
  );

  it.each([
    ['https://linear.app/', false, 'Linear Calendar'],
    ['https://linear.app/changelog/identity', false, 'Linear Calendar'],
    ['https://linear.app/calendar/overview', false, 'Linear Calendar'],
    ['https://linear.app/docs/calendar/overview', false, 'Linear Calendar'],
    ['https://calendar.example/overview', true, 'Linear Calendar'],
    ['https://linear.app/changelog/identity', false, 'Calendar'],
    ['https://linear.app/changelog/identity', false, 'Calendar Pro'],
  ])(
    '처음 요청한 제품의 베타를 인용하지 않아도 별도 제품의 출시를 반영하지 않는다 (%s, %s, %s)',
    (identityUrl, external, name) => {
      const originalUrl = 'https://linear.app/';
      const identity = name + ' is a separate scheduling product.';
      const beta = 'On March 1, 2020, Linear CSV export entered private beta for invited workspace admins.';
      const released = `On April 2, 2020, ${name} released CSV export to all customers.`;
      const result = ProductResearchService.buildDraftValidator({
        raw: {
          ...llmPayload(),
          name,
          nameAnchors: [{ sourceId: 's1', excerpt: identity }],
          summary: null,
          summaryAnchors: [],
          features: [
            {
              name: 'CSV export',
              summary: 'Exports rows to CSV.',
              anchors: [{ sourceId: 's3', excerpt: released, productNames: [name], availabilityHold: null }],
              scopeAnchors: [],
              sourceComparisons: [],
            },
          ],
        },
        originalUrl,
        sources: [
          source({
            url: identityUrl,
            snippet: identity,
            ...(external ? { hostname: 'calendar.example', relationToInput: 'EXTERNAL' as const } : {}),
          }),
          source({ id: 's2', url: originalUrl + 'changelog/1', snippet: beta }),
          source({ id: 's3', url: originalUrl + 'changelog/2', snippet: released }),
        ],
        categories: [],
        model: 'test',
        promptVersion: 'research-v6',
      });
      expect(result.features).toEqual([]);
      expect(result.heldFeatures?.[0]?.availability).toMatchObject({
        stage: 'LIMITED_BETA',
        anchor: { excerpt: beta },
      });
    }
  );

  it('제품을 명시하지 않은 같은 호스트의 발췌는 제품 확인이 필요한 상태로 남긴다', () => {
    const draft = ProductResearchService.buildDraftValidator({
      raw: llmPayload(),
      originalUrl: 'https://linear.app/',
      sources: [source()],
      categories: [],
      model: 'test',
      promptVersion: 'test',
    });
    expect(draft.features[0]?.anchors).toEqual([
      { sourceId: 's1', excerpt: '빠르게 이슈를 관리합니다', productScope: 'UNCONFIRMED' },
    ]);
  });

  it.each([
    ['linear.app', '/', false],
    ['www.linear.app', '/', false],
    ['linear.app', '/features/issue-tracking', false],
    ['www.linear.app', '/features/issue-tracking', false],
    ['linear.app', '/', true],
    ['www.linear.app', '/', true],
  ])('checks uncited publisher evidence from www and apex (%s%s, unnamed %s)', (host, path, unnamed) => {
    const originalUrl = `https://${host}${path}`;
    const publisher = host === 'linear.app' ? 'www.linear.app' : 'linear.app';
    const releaseUrl =
      path === '/' && !unnamed
        ? `https://${publisher}/changelog/release`
        : originalUrl.replace(/\/$/u, '') + '/release';
    const identity = 'Linear is an issue tracker.';
    const released = 'On April 2, 2020, Linear released CSV export to all customers.';
    const laterBeta = unnamed
      ? 'Available to invited workspace administrators. Each workspace can export up to 500 rows per day.'
      : 'On July 1, 2020, Linear CSV export returned to private beta for invited administrators.';
    const sources = normalizeResearchSources(
      [
        { title: 'Linear', url: `https://${publisher}/`, description: identity },
        { title: 'CSV export release', url: releaseUrl, description: released },
        {
          title: unnamed ? 'CSV export: Private beta' : 'CSV export beta',
          url: `https://${publisher}/changelog/beta`,
          description: laterBeta,
        },
      ],
      host
    );
    const result = ProductResearchService.buildDraftValidator({
      raw: {
        ...llmPayload(),
        nameAnchors: [{ sourceId: 's1', excerpt: identity }],
        summary: null,
        summaryAnchors: [],
        features: [
          {
            name: 'CSV export',
            summary: 'Export rows to CSV.',
            anchors: [{ sourceId: 's2', excerpt: released, productNames: ['Linear'], availabilityHold: null }],
            scopeAnchors: [],
            sourceComparisons: [],
          },
        ],
      },
      originalUrl,
      sources,
      categories: [],
      model: 'test',
      promptVersion: 'research-v6',
    });
    expect(result.features).toEqual([]);
    expect(result.heldFeatures?.[0]?.availability).toMatchObject({
      stage: unnamed ? 'REVIEW_REQUIRED' : 'LIMITED_BETA',
      anchor: { excerpt: laterBeta },
    });
  });

  it.each([
    ['Suite Mail', 'Mail', 'Mail and Calendar both export their data.'],
    ['Suite Mail', 'Mail', 'Both Mail and Calendar export their data.'],
    ['Suite Mail', 'Mail', 'In both Mail and Calendar, you can export your data.'],
    ['Suite Mail', 'Mail', 'You can export data from both Mail and Calendar.'],
    ['Suite Mail', 'Mail', 'Mail, Calendar 모두 데이터를 내보낼 수 있습니다.'],
    ['Mail', 'Suite Mail', 'Suite Mail and Calendar both export their data.'],
    ['Mail by Suite', 'Mail by Suite', 'Mail by Suite and Calendar both export their data.'],
    [
      'Suite Mail for Business',
      'Suite Mail for Business',
      'Suite Mail for Business and Calendar both export their data.',
    ],
    ['Suite Mail', 'Mail', 'Mail과 Calendar는 데이터를 내보낼 수 있습니다.'],
    ['Suite Mail', 'Mail', 'Mail and Calendar both allow only administrators to export data.'],
    ['Suite Mail', 'Mail', 'Mail and Calendar both support CSV exports without a paid plan.'],
  ])(
    '공용 문서에서 %s의 별칭 %s를 인식하고 Calendar 전용 기능은 제외한다',
    (identityName, citedName, sharedPassage) => {
      const contrast = 'Calendar books rooms, but Mail does not.';
      const sources = [
        source({ id: 'mail', url: 'https://suite.example/products/mail', snippet: `${identityName} is an email app.` }),
        source({ id: 'calendar', url: 'https://suite.example/products/calendar', snippet: 'Calendar books rooms.' }),
        source({
          id: 'help',
          url: 'https://help.suite.example/export',
          snippet: sharedPassage,
          extraSnippets: ['Scheduled exports are also available.', contrast],
        }),
      ].map(item => ({ ...item, hostname: new URL(item.url).hostname }));
      const raw = {
        name: identityName,
        nameAnchors: [{ sourceId: 'mail', excerpt: sources[0]!.snippet }],
        features: [
          {
            name: 'Room booking',
            summary: 'Book a room.',
            scopeAnchors: [],
            sourceComparisons: [],
            anchors: [{ sourceId: 'calendar', excerpt: sources[1]!.snippet, productNames: ['Calendar'] }],
          },
          {
            name: 'Export',
            summary: 'Export your data.',
            scopeAnchors: [],
            sourceComparisons: [],
            anchors: [
              { sourceId: 'help', excerpt: sharedPassage, productNames: [citedName, 'Calendar'] },
              { sourceId: 'help', excerpt: sources[2]!.extraSnippets[0], productNames: [] },
            ],
          },
          {
            name: 'Scheduled export',
            summary: 'Schedule exports.',
            scopeAnchors: [],
            sourceComparisons: [],
            anchors: [{ sourceId: 'help', excerpt: sources[2]!.extraSnippets[0], productNames: ['Mail'] }],
          },
          {
            name: 'Room booking comparison',
            summary: 'Compare room booking.',
            scopeAnchors: [],
            sourceComparisons: [],
            anchors: [{ sourceId: 'help', excerpt: contrast, productNames: ['Mail', 'Calendar'] }],
          },
        ],
      };
      const draft = ProductResearchService.buildDraftValidator({
        raw,
        originalUrl: 'https://suite.example/products/mail',
        sources,
        categories: [],
        model: 'test',
        promptVersion: 'test',
      });
      expect(draft.features.map(feature => feature.name)).toEqual([
        'Export',
        'Scheduled export',
        'Room booking comparison',
      ]);
      expect(draft.features.map(feature => feature.anchors.map(anchor => anchor.productScope))).toEqual([
        ['TARGET', 'UNCONFIRMED'],
        ['UNCONFIRMED'],
        ['UNCONFIRMED'],
      ]);
    }
  );

  it.each([
    { excerpt: 'Calendar books rooms when an invitation arrives in Mail.', productNames: ['Mail'] },
    { excerpt: 'Calendar checks all meeting rooms when a request arrives in Mail.', productNames: ['Mail'] },
    {
      excerpt: 'Mail and Calendar integration makes it possible to book rooms in Calendar.',
      productNames: ['Mail'],
    },
    {
      excerpt: 'Calendar is the only product of Mail and Calendar that can book rooms.',
      productNames: ['Mail', 'Calendar'],
    },
  ])('다른 제품 페이지의 $excerpt 발췌는 등록 전 확인 대상으로 둔다', ({ excerpt, productNames }) => {
    const draft = ProductResearchService.buildDraftValidator({
      raw: {
        name: 'Mail',
        nameAnchors: [{ sourceId: 'mail', excerpt: 'Mail handles email.' }],
        features: [
          {
            name: 'Room booking',
            summary: 'Book a room.',
            anchors: [{ sourceId: 'calendar', excerpt, productNames }],
            scopeAnchors: [],
            sourceComparisons: [],
          },
        ],
      },
      originalUrl: 'https://suite.example/products/mail',
      sources: [
        source({
          id: 'mail',
          hostname: 'suite.example',
          url: 'https://suite.example/products/mail',
          snippet: 'Mail handles email.',
        }),
        source({
          id: 'calendar',
          hostname: 'suite.example',
          url: 'https://suite.example/products/calendar',
          snippet: excerpt,
        }),
      ],
      categories: [],
      model: 'test',
      promptVersion: 'test',
    });
    expect(draft.features[0]?.anchors[0]?.productScope).toBe('UNCONFIRMED');
  });

  it.each([
    ['/mail', 'Calendar', '/calendar', 'Calendar books rooms.'],
    ['/products/mail', 'Calendar', '/products/mail', 'Mail integrates with Calendar.'],
    ['/products/mail', 'Suite Mail', '/products/mail', 'Suite Mail provides email.'],
  ])(
    '제출 경로 %s에서 이름 %s만으로 다른 제품 기능을 기본 제안하지 않는다',
    (path, name, identityPath, identityQuote) => {
      const otherProduct = name === 'Suite Mail' ? 'Suite' : 'Calendar';
      const otherPath = `/products/${otherProduct.toLowerCase()}`;
      const excerpt = `${otherProduct} books rooms.`;
      const draft = ProductResearchService.buildDraftValidator({
        raw: {
          name,
          nameAnchors: [{ sourceId: 'identity', excerpt: identityQuote }],
          features: [
            {
              name: 'Booking',
              summary: 'Book a room.',
              scopeAnchors: [],
              sourceComparisons: [],
              anchors: [{ sourceId: 'feature', excerpt, productNames: [otherProduct] }],
            },
          ],
        },
        originalUrl: `https://suite.example${path}`,
        sources: [
          source({
            id: 'identity',
            hostname: 'suite.example',
            url: `https://suite.example${identityPath}`,
            snippet: identityQuote,
          }),
          source({
            id: 'feature',
            hostname: 'suite.example',
            url: `https://suite.example${otherPath}`,
            snippet: excerpt,
          }),
        ],
        categories: [],
        model: 'test',
        promptVersion: 'test',
      });
      expect(draft.features.flatMap(feature => feature.anchors.map(anchor => anchor.productScope))).toEqual(
        otherProduct === 'Suite' ? [] : ['UNCONFIRMED']
      );
    }
  );

  it('생성 schema는 저장 가능한 기능 요약 255자를 한도로 제공한다', () => {
    const schema = ProductResearchService.researchResponseFormat().json_schema.schema;
    expect(schema.properties.features.items.properties.summary.maxLength).toBe(255);
  });

  it.each([255, 256, 300])('기능 요약 %i자의 생성과 검토 등록 경계가 일치한다', length => {
    const summary = '가'.repeat(length);
    const raw = {
      ...llmPayload(),
      features: [{ ...llmPayload().features[0], summary }],
    };
    const build = () =>
      ProductResearchService.buildDraftValidator({
        raw,
        originalUrl: 'https://linear.app/',
        sources: [source()],
        categories: [],
        model: 'test',
        promptVersion: 'research-v1',
      });
    const review = new ProductResearchReviewService();
    const input = {
      researchJobId: 'job-1',
      name: 'Linear',
      slug: 'linear',
      summary: '이슈 트래킹 도구',
      logoUrl: 'https://linear.app/logo.png',
      officialUrl: 'https://linear.app/',
      officialUrlConfirmed: false,
      categoryIds: [],
      features: raw.features,
      tags: [],
    };
    if (length === 255) {
      const draft = build();
      expect(draft.features[0].summary).toBe(summary);
      expect(review.validateReviewedInput({ ...input, features: draft.features }).features[0].summary).toBe(summary);
    } else {
      expect(build).toThrow(/features\[0\].*(summary|요약)/);
      expect(() => review.validateReviewedInput(input)).toThrow(/기능 1.*255.*초과/);
    }
  });

  it.each(['CSV 내보내기를 지원합니다', '모든 플랫폼에서 CSV 내보내기를 지원합니다'])(
    'keeps an exact source condition when the summary reads "%s"',
    summary => {
      const scopedExcerpt = '웹 Pro 플랜에서만 CSV 내보내기를 지원합니다';
      const feature = llmPayload().features[0];
      const draft = ProductResearchService.buildDraftValidator({
        raw: {
          ...llmPayload(),
          features: [
            {
              ...feature,
              name: 'CSV 내보내기',
              summary,
              anchors: [{ sourceId: 's1', excerpt: 'CSV 내보내기를 지원합니다' }],
              scopeAnchors: [{ sourceId: 's1', excerpt: scopedExcerpt }],
            },
            { ...feature, scopeAnchors: [] },
          ],
        },
        originalUrl: 'https://linear.app/',
        sources: [source({ extraSnippets: [scopedExcerpt, '빠르게 이슈를 관리합니다'] })],
        categories: [],
        model: 'test',
        promptVersion: 'research-v4',
      });
      expect(draft.features[0]).toMatchObject({
        summary,
        scopeAnchors: [{ sourceId: 's1', excerpt: scopedExcerpt, productScope: 'UNCONFIRMED' }],
      });
      expect(draft.features[1]).toMatchObject({ summary: '이슈를 빠르게 관리', scopeAnchors: [] });
    }
  );

  it.each([
    {
      excerpt: 'Export CSV files.',
      condition: 'CSV export requires a Pro subscription.',
      summary: 'CSV export is available on all supported platforms.',
      combinedPassage: false,
    },
    {
      excerpt: 'CSV 내보내기 지원.',
      condition: '이 기능은 웹 Pro 플랜에서만 사용할 수 있습니다.',
      summary: '모든 플랫폼에서 CSV 내보내기를 지원합니다.',
      combinedPassage: true,
    },
    {
      excerpt: 'CSV 내보내기 지원.',
      condition: '단, 웹 Pro 플랜에서만 사용할 수 있습니다.',
      summary: '모든 플랫폼에서 CSV 내보내기를 지원합니다.',
      combinedPassage: true,
    },
    {
      name: 'SSO',
      excerpt: 'SSO is supported.',
      condition: 'SSO requires a Pro subscription.',
      summary: 'SSO is available on all supported platforms.',
      combinedPassage: true,
    },
  ])(
    'keeps a scoped excerpt quoted separately from the feature description',
    ({ name, excerpt, condition, summary, combinedPassage }) => {
      const payload = llmPayload();
      const scopeAnchors = [{ sourceId: 's1', excerpt: condition }];
      const draft = ProductResearchService.buildDraftValidator({
        raw: {
          ...payload,
          features: [
            {
              ...payload.features[0],
              name: name ?? payload.features[0].name,
              summary,
              anchors: [{ sourceId: 's1', excerpt }],
              scopeAnchors,
            },
          ],
        },
        originalUrl: 'https://linear.app/',
        sources: [source({ extraSnippets: combinedPassage ? [`${excerpt} ${condition}`] : [excerpt, condition] })],
        categories: [],
        model: 'test',
        promptVersion: 'research-v4',
      });
      expect(draft.features[0]).toMatchObject({ summary, scopeAnchors });
    }
  );

  it.each([
    { excerpt: '웹 Pro 플랜에서 CSV 내보내기 지원', summary: 'CSV 내보내기를 지원합니다', keepsScope: true },
    { excerpt: 'CSV 내보내기 지원', summary: '모든 플랫폼에서 무료로 CSV를 내보낼 수 있습니다', unconfirmed: true },
    { name: '무료 CSV 내보내기', excerpt: 'CSV 내보내기 지원', summary: 'CSV 내보내기 지원', unconfirmed: true },
    { name: 'Free CSV export', excerpt: 'Export CSV files.', summary: 'Export CSV files.', unconfirmed: true },
    { excerpt: 'CSV export requires a Pro subscription.', summary: 'Export CSV files.', keepsScope: true },
    {
      excerpt: 'Export CSV files.',
      summary: 'CSV export is available on all supported platforms.',
      unrelatedQuote: 'SAML SSO is available with the Business plan.',
      unconfirmed: true,
    },
    {
      excerpt: 'Share files with the team.',
      summary: 'File sharing is available on all supported platforms.',
      unrelatedQuote: 'SAML SSO is available with the Business plan.',
      unconfirmed: true,
    },
    {
      excerpt: 'CSV 내보내기를 사용할 수 있습니다.',
      summary: '모든 플랫폼에서 CSV 내보내기를 지원합니다.',
      unrelatedQuote: 'SAML SSO는 Business 플랜에서만 사용할 수 있습니다.',
      unconfirmed: true,
    },
    {
      excerpt: 'CSV 내보내기 지원',
      summary: '모든 플랫폼에서 무료로 CSV를 내보낼 수 있습니다',
      unrelatedQuote: '무료 데모를 신청하세요.',
      unconfirmed: true,
    },
    { excerpt: 'Export CSV files.', summary: 'CSV export is available on all supported platforms.', unconfirmed: true },
    { excerpt: 'Enter any text in the answer box', summary: 'Accepts free-form text' },
    { excerpt: 'View settled invoices', summary: 'View paid invoices' },
    { excerpt: 'Read articles without advertisements.', summary: 'Read ad-free' },
    { excerpt: 'Monitor unused disk capacity.', summary: 'Show free disk space' },
    { name: 'Hands-free voice controls', excerpt: 'Control the app by voice.', summary: 'Use voice controls' },
  ])(
    'keeps only evidence-backed conditions for "$summary"',
    ({ name, excerpt, summary, keepsScope, unconfirmed, unrelatedQuote }) => {
      const payload = llmPayload();
      const anchor = { sourceId: 's1', excerpt };
      const draft = ProductResearchService.buildDraftValidator({
        raw: {
          ...payload,
          features: [
            {
              ...payload.features[0],
              name: name ?? payload.features[0].name,
              summary,
              anchors: [anchor],
              scopeAnchors: unrelatedQuote ? [{ sourceId: 's1', excerpt: unrelatedQuote }] : [],
            },
            {
              ...payload.features[0],
              name: '댓글',
              summary: '댓글을 남깁니다.',
              anchors: [{ sourceId: 's1', excerpt: '댓글을 남깁니다' }],
            },
          ],
        },
        originalUrl: 'https://linear.app/',
        sources: [source({ extraSnippets: [excerpt, unrelatedQuote ?? '', '댓글을 남깁니다'].filter(Boolean) })],
        categories: [],
        model: 'test',
        promptVersion: 'research-v4',
      });
      const names = draft.features.map(feature => feature.name);
      if (unconfirmed) {
        expect(names).toEqual(['댓글']);
        expect(draft.heldFeatures).toMatchObject([
          { availability: { stage: 'REVIEW_REQUIRED', anchor: { sourceId: 's1', excerpt } } },
        ]);
        expect(draft.heldFeatures?.[0]?.summary).not.toBe(summary);
      } else {
        expect(names).toHaveLength(2);
        expect(draft.features[0]).toMatchObject({ summary, scopeAnchors: keepsScope ? [anchor] : [] });
      }
    }
  );

  it.each([
    ['모든 기기에서 할 일을 동기화합니다.', 'In perfect sync across all your devices'],
    ['모든 기기에서 오프라인으로 파일을 봅니다.', 'Get offline access on all your devices'],
    ['모든 기기에서 메모를 엽니다.', 'Open notes on every one of your devices.'],
    ['Sync tasks on all devices.', 'Sync tasks across all of your devices.'],
    ['모든 기기에서 메모를 엽니다.', 'Open notes on your phone, tablet, and computer.'],
    ['모든 기기에서 메모를 엽니다.', '스마트폰, 태블릿, 노트북에서 메모를 볼 수 있습니다.'],
    ['구독자에게 유료 뉴스레터를 판매합니다.', 'Notion lets you offer paid subscriptions to your readers.'],
    ['유료 구독을 만들어 판매합니다.', 'Create subscriptions your readers pay for.'],
    ['유료 회원을 한곳에서 관리합니다.', 'Manage members who pay you.'],
    ['Sell paid plans to your members.', 'Charge your members a monthly price.'],
    ['저작권 걱정 없는 무료 음악을 제공합니다.', 'Notion includes a royalty-free music library.'],
  ])('기기 표현과 기능이 다루는 대상의 요금을 근거 없는 조건으로 보지 않는다 (%s)', (summary, excerpt) => {
    const payload = llmPayload();
    const draft = ProductResearchService.buildDraftValidator({
      raw: {
        ...payload,
        features: [{ ...payload.features[0], summary, anchors: [{ sourceId: 's1', excerpt }], scopeAnchors: [] }],
      },
      originalUrl: 'https://linear.app/',
      sources: [source({ extraSnippets: [excerpt] })],
      categories: [],
      model: 'test',
      promptVersion: 'test',
    });
    expect(draft.features).toMatchObject([{ summary, scopeAnchors: [] }]);
    expect(draft.heldFeatures ?? []).toEqual([]);
  });

  it.each([
    ['모든 기기에서 무료로 동기화합니다.', 'In perfect sync across all your devices'],
    ['모든 요금제에서 동기화합니다.', 'In perfect sync across all your devices'],
    ['모든 플랫폼에서 동기화합니다.', 'In perfect sync across all your devices'],
    ['모든 기기에서 메모를 엽니다.', 'Open notes across all your Apple devices.'],
    ['모든 기기에서 메모를 엽니다.', 'Open notes on your phone and tablet.'],
    ['모든 기기에서 메모를 엽니다.', 'Open notes on your computer, but not on your phone or tablet.'],
    ['유료 구독에서 뉴스레터를 보냅니다.', 'Send newsletters to your readers.'],
    ['유료 회원에게 뉴스레터 기능을 제공합니다.', 'Send newsletters to your readers.'],
    ['저작권 걱정 없는 음악을 무료로 제공합니다.', 'Notion includes a royalty-free music library.'],
    ['무료 음악을 제공합니다.', 'Notion includes a music library.'],
    ['유료 구독을 판매하는 기능을 무료로 씁니다.', 'Notion lets you offer paid subscriptions to your readers.'],
  ])('근거 없는 넓은 조건은 확정하지 않고 확인하도록 남긴다 (%s, %s)', (summary, excerpt) => {
    const payload = llmPayload();
    const draft = ProductResearchService.buildDraftValidator({
      raw: {
        ...payload,
        features: [{ ...payload.features[0], summary, anchors: [{ sourceId: 's1', excerpt }], scopeAnchors: [] }],
      },
      originalUrl: 'https://linear.app/',
      sources: [source({ extraSnippets: [excerpt] })],
      categories: [],
      model: 'test',
      promptVersion: 'test',
    });
    expect(draft.features).toEqual([]);
    expect(draft.heldFeatures).toHaveLength(1);
    expect(draft.heldFeatures?.[0]?.summary).not.toContain(summary);
  });

  describe('원문에 적힌 이용 조건', () => {
    const draftOf = (excerpt: string, summary = '기능을 설명합니다.') => {
      const payload = llmPayload();
      return ProductResearchService.buildDraftValidator({
        raw: {
          ...payload,
          features: [{ ...payload.features[0], summary, anchors: [{ sourceId: 's1', excerpt }], scopeAnchors: [] }],
        },
        originalUrl: 'https://linear.app/',
        sources: [source({ extraSnippets: [excerpt] })],
        categories: [],
        model: 'test',
        promptVersion: 'test',
      });
    };

    it.each([
      'This action is available on the Business and Enterprise Plans.',
      'Available to workspaces on our Enterprise plan',
      'Linear SAML SSO is available on Business and Enterprise plans.',
      'Linear offers audit logs on Plus, Business, and Enterprise plans.',
      'Linear includes SSO with the Business plan or higher.',
      'Linear은 비즈니스 요금제 이상에서 SAML SSO를 제공합니다.',
      'Linear은 프로 플랜 이용자에게 분석을 제공합니다.',
      'Linear supports payments only in the US.',
      'Linear payments are available in the United States only.',
      'Linear is only available to customers in the U.K.',
      'Linear은 미국에서만 결제 기능을 지원합니다.',
      'Linear은 베트남에서만 결제 기능을 지원합니다.',
      'Linear은 국내 사용자에게만 환급을 제공합니다.',
      'Linear은 멤버십 회원에게만 오프라인 저장을 제공합니다.',
      'Linear의 오프라인 저장은 구독자만 사용할 수 있습니다.',
      'Linear offers downloads exclusively for Premium members.',
      'Linear의 녹음은 가입자만 쓸 수 있습니다.',
      'Linear은 안드로이드에서만 위젯을 지원합니다.',
      'Linear의 위젯은 아이폰 전용입니다.',
    ])('모델이 표시하지 않은 조건도 등록 전에 확인하게 한다 (%s)', excerpt => {
      expect(draftOf(excerpt).features).toMatchObject([{ scopeAnchors: [{ sourceId: 's1', excerpt }] }]);
    });

    it.each([
      '미국 드라마를 볼 수 있습니다.',
      '미국에서 결제할 수 있습니다.',
      '한국어와 일본어를 지원합니다.',
      '구독자에게만 공개할 글을 쓸 수 있습니다.',
      '멤버십 회원을 관리합니다.',
      '여러 요금제를 비교합니다.',
      '안드로이드 앱을 만들 수 있습니다.',
      'Watch the latest shows from the US.',
      'Plan trips across the US.',
      'Make travel plans with your friends.',
      'Import events from Google Calendar.',
      'Send newsletters to subscribers.',
    ])('이용을 제한하지 않는 문장에는 조건을 붙이지 않는다 (%s)', excerpt => {
      expect(draftOf(excerpt).features).toMatchObject([{ scopeAnchors: [] }]);
    });

    it.each([
      'Linear은 미국에서만 CSV 내보내기를 지원합니다.',
      'Linear offers CSV export on Business and Enterprise plans.',
    ])('제한된 이용 조건은 모든 플랫폼이나 무료의 근거가 되지 않는다 (%s)', excerpt => {
      const draft = draftOf(excerpt, '모든 플랫폼에서 무료로 CSV를 내보냅니다.');
      expect(draft.features).toEqual([]);
      expect(draft.heldFeatures).toMatchObject([{ scopeAnchors: [{ sourceId: 's1', excerpt }] }]);
    });
  });

  it('keeps the target feature and discards a condition explicitly attributed to another product', () => {
    const identity = 'Mail handles email.';
    const mailExcerpt = 'Mail exports CSV files.';
    const calendarExcerpt = 'Calendar supports exports with the Pro plan.';
    const draft = ProductResearchService.buildDraftValidator({
      raw: {
        name: 'Mail',
        nameAnchors: [{ sourceId: 'mail', excerpt: identity }],
        features: [
          {
            name: 'CSV export',
            summary: 'Export CSV files.',
            anchors: [{ sourceId: 'mail', excerpt: mailExcerpt, productNames: ['Mail'] }],
            scopeAnchors: [{ sourceId: 'calendar', excerpt: calendarExcerpt, productNames: ['Calendar'] }],
            sourceComparisons: [],
          },
        ],
      },
      originalUrl: 'https://suite.example/products/mail',
      sources: [
        source({
          id: 'mail',
          url: 'https://suite.example/products/mail',
          hostname: 'suite.example',
          snippet: identity,
          extraSnippets: [mailExcerpt],
        }),
        source({
          id: 'calendar',
          url: 'https://suite.example/products/calendar',
          hostname: 'suite.example',
          snippet: calendarExcerpt,
        }),
      ],
      categories: [],
      model: 'test',
      promptVersion: 'research-v4',
    });
    expect(draft.features[0]).toMatchObject({
      anchors: [{ sourceId: 'mail', excerpt: mailExcerpt, productScope: 'TARGET' }],
      scopeAnchors: [],
    });
  });

  it('rejects a model-supplied condition missing from the cited source', () => {
    const payload = llmPayload();
    expect(() =>
      ProductResearchService.buildDraftValidator({
        raw: {
          ...payload,
          features: [{ ...payload.features[0], scopeAnchors: [{ sourceId: 's1', excerpt: '모든 플랫폼 무료' }] }],
        },
        originalUrl: 'https://linear.app/',
        sources: [source()],
        categories: [],
        model: 'test',
        promptVersion: 'research-v4',
      })
    ).toThrow('features[0].scopeAnchors의 발췌가 출처에 존재하지 않습니다.');
  });

  it('accepts a valid anchored payload', () => {
    const sources = [source()];
    const draft = ProductResearchService.buildDraftValidator({
      raw: llmPayload(),
      originalUrl: 'https://linear.app/',
      sources,
      categories: [],
      model: 'test-model',
      promptVersion: 'research-v1',
    });
    expect(draft.version).toBe(PRODUCT_RESEARCH_DRAFT_VERSION);
    expect(draft.identity.name.value).toBe('Linear');
    expect(draft.sourceSnapshotHash).toBe(hashSourceSnapshot(sources));
  });

  it('rejects fabricated excerpts', () => {
    expect(() =>
      ProductResearchService.buildDraftValidator({
        raw: { ...llmPayload(), nameAnchors: [{ sourceId: 's1', excerpt: '없는 문장' }] },
        originalUrl: 'https://linear.app/',
        sources: [source()],
        categories: [],
        model: 'test-model',
        promptVersion: 'research-v1',
      })
    ).toThrow();
  });
  const repeatedExcerpt =
    'Linear connects project updates with their issue history so teams can review changes to assignments and due dates in one place.';
  const separateObservation =
    'We used Linear for a week and could see the original assignment in the issue history after moving the project to another team.';

  it.each([
    ['하나로 세는 동일 발췌', [repeatedExcerpt, repeatedExcerpt, repeatedExcerpt], 'SINGLE_EXTERNAL'],
    ['같은 제품명만 포함한 발췌', ['Linear', 'Linear'], 'MULTIPLE_EXTERNAL'],
    ['별도 관찰을 함께 인용한 발췌', [repeatedExcerpt, repeatedExcerpt, separateObservation], 'MULTIPLE_EXTERNAL'],
  ])('%s에서도 인용과 원문 링크를 유지한다', (_label, excerpts, evidenceType) => {
    const sources = normalizeResearchSources(
      excerpts.map((excerpt, index) => ({
        title: `기사 ${index + 1}`,
        url: `https://article-${index + 1}.example/linear`,
        description: index === 1 ? excerpt.replace(/ /g, '  ') : excerpt,
      })),
      'linear.app'
    );
    const anchors = excerpts.map((excerpt, index) => ({ sourceId: sources[index]!.id, excerpt }));
    const originalSources = structuredClone(sources);
    const originalHash = hashSourceSnapshot(sources);

    const draft = ProductResearchService.buildDraftValidator({
      raw: {
        name: 'Linear',
        nameAnchors: anchors,
        summary: '프로젝트 관리 도구',
        summaryAnchors: anchors,
        features: [],
      },
      originalUrl: 'https://linear.app/',
      sources,
      categories: [],
      model: 'test',
      promptVersion: 'research-v1',
    });

    expect(draft.identity.name).toEqual({ value: 'Linear', anchors, evidenceType });
    expect(draft.summary).toEqual({ value: '프로젝트 관리 도구', anchors, evidenceType });
    expect(draft.sources).toEqual(originalSources);
    expect(draft.sourceSnapshotHash).toBe(originalHash);
  });

  it('다른 관찰을 추가하지 않은 같은 기사의 부분 인용은 별도 근거로 세지 않는다', () => {
    const sources = normalizeResearchSources(
      ['first', 'second', 'third'].map(id => ({
        title: 'Linear',
        url: `https://${id}.example/linear`,
        description: repeatedExcerpt,
      })),
      'linear.app'
    );
    const anchors = [
      ...sources.map(({ id }) => ({ sourceId: id, excerpt: repeatedExcerpt })),
      { sourceId: sources[0]!.id, excerpt: 'changes to assignments and due dates' },
    ];

    const draft = ProductResearchService.buildDraftValidator({
      raw: { name: 'Linear', nameAnchors: anchors, features: [] },
      originalUrl: 'https://linear.app/',
      sources,
      categories: [],
      model: 'test',
      promptVersion: 'research-v1',
    });

    expect(draft.identity.name).toEqual({ value: 'Linear', anchors, evidenceType: 'SINGLE_EXTERNAL' });
  });

  it('보류 제안을 합칠 때 별도 외부 관찰을 최종 근거 분류에 포함한다', () => {
    const copied =
      'Linear issue history keeps changes to each assignment and project date together for workspace administrators to review.';
    const unique =
      'In Linear issue history, I could still see the original assignee after moving projects to a different team.';
    const excerpts = [copied, copied, unique];
    const sources = normalizeResearchSources(
      excerpts.map((description, index) => ({
        title: 'Linear issue history',
        url: `https://article-${index + 1}.example/linear`,
        description,
      })),
      'linear.app'
    );
    const anchors = excerpts.map((excerpt, index) => ({
      sourceId: sources[index]!.id,
      excerpt,
      productNames: ['Linear'],
    }));
    const draft = ProductResearchService.buildDraftValidator({
      raw: {
        name: 'Linear',
        nameAnchors: [{ sourceId: anchors[0]!.sourceId, excerpt: 'Linear' }],
        features: [
          {
            name: 'Issue history',
            summary: 'Issue history is in private beta.',
            anchors: anchors.slice(0, 2),
            scopeAnchors: [],
            sourceComparisons: [],
          },
          {
            name: 'Issue history',
            summary: 'Issue history preserves the original assignee.',
            anchors: anchors.slice(2),
            scopeAnchors: [],
            sourceComparisons: [],
          },
        ],
      },
      originalUrl: 'https://linear.app/',
      sources,
      categories: [],
      model: 'test',
      promptVersion: 'research-v6',
    });

    expect(draft.features).toEqual([]);
    expect(draft.heldFeatures).toHaveLength(1);
    expect(draft.heldFeatures?.[0]).toMatchObject({
      anchors: anchors.map(({ sourceId, excerpt }) => ({ sourceId, excerpt, productScope: 'TARGET' })),
      evidenceType: 'MULTIPLE_EXTERNAL',
    });
  });

  describe('다른 제품이 섞였다는 주의', () => {
    const warningsOf = (originalUrl: string, otherPages: string[], warnings: string[] = []) =>
      ProductResearchService.buildDraftValidator({
        raw: {
          name: 'Suite',
          nameAnchors: [{ sourceId: 's1', excerpt: 'Suite는 협업 서비스입니다.' }],
          features: [],
          warnings,
        },
        originalUrl,
        sources: [originalUrl, ...otherPages.map(page => new URL(page, originalUrl).href)].map((url, index) =>
          source({
            id: `s${index + 1}`,
            url,
            hostname: new URL(url).hostname,
            title: 'Suite',
            snippet: 'Suite는 협업 서비스입니다.',
          })
        ),
        categories: [],
        model: 'test',
        promptVersion: 'test',
      }).warnings;

    it.each([
      ['https://suite.example/', ['/pricing', '/help', '/help/start', '/ko/pricing', '/docs/api', '/blog/launch']],
      ['https://suite.example/ko', ['/', '/en', '/ko/pricing', '/help']],
      ['https://www.suite.example/', ['https://suite.example/pricing', '/products', '/product/features']],
      ['https://suite.example/', ['/products/suite']],
      ['https://suite.example/tool', ['/', '/tool/pricing', '/pricing', '/ko/tool', '/help/tool']],
      ['https://suite.example/products/mail', ['/', '/products', '/products/mail/pricing', '/mail', '/pricing']],
      ['https://github.com/suite/app', ['/suite/app/releases', '/suite/app/blob/main/README.md']],
      [
        'https://play.google.com/store/apps/details?id=com.suite.app',
        ['/store/apps/details?hl=ko&id=com.suite.app', '/store/apps/dev?id=123'],
      ],
      [
        'https://chromewebstore.google.com/detail/suite/ddkjiahejlhfcafbddmgiahcphecmpfh',
        ['/detail/ddkjiahejlhfcafbddmgiahcphecmpfh', '/detail/suite-app/ddkjiahejlhfcafbddmgiahcphecmpfh/reviews'],
      ],
    ])('%s의 같은 제품 페이지에는 붙이지 않는다', (originalUrl, pages) => {
      expect(warningsOf(originalUrl, pages)).not.toContain('AMBIGUOUS_PRODUCT');
    });

    it.each([
      ['https://suite.example/', '/products/calendar'],
      ['https://suite.example/', '/ko/products/calendar/pricing'],
      ['https://suite.example/ko', '/products/calendar'],
      ['https://www.suite.example/', 'https://suite.example/products/calendar'],
      ['https://suite.example/tool', '/another-tool'],
      ['https://suite.example/tool', '/another-tool/pricing'],
      ['https://suite.example/products/mail', '/products/calendar'],
      ['https://suite.example/apps/mail', '/apps/calendar'],
      ['https://github.com/suite/app', '/suite/other'],
      ['https://play.google.com/store/apps/details?id=com.suite.app', '/store/apps/details?id=com.other.app'],
      [
        'https://chromewebstore.google.com/detail/suite/ddkjiahejlhfcafbddmgiahcphecmpfh',
        '/detail/suite/abcdefghijklmnopabcdefghijklmnop',
      ],
    ])('%s의 자료에 %s가 섞이면 붙인다', (originalUrl, page) => {
      expect(warningsOf(originalUrl, ['/pricing', page])).toContain('AMBIGUOUS_PRODUCT');
    });

    it('모델이 보낸 주의는 그대로 남긴다', () => {
      expect(warningsOf('https://suite.example/', ['/pricing'], ['AMBIGUOUS_PRODUCT'])).toContain('AMBIGUOUS_PRODUCT');
    });
  });

  it('같은 hostname의 다른 제품 경로는 서버 경고를 만들고 외부 근거를 독립 검증으로 승격하지 않는다', () => {
    const draft = ProductResearchService.buildDraftValidator({
      raw: {
        name: 'Suite',
        nameAnchors: [
          { sourceId: 's1', excerpt: '제품' },
          { sourceId: 's2', excerpt: '제품' },
        ],
        features: [],
      },
      originalUrl: 'https://input.example/tool',
      sources: [
        source({
          id: 's1',
          hostname: 'suite.example',
          url: 'https://suite.example/tool/a',
          snippet: '제품',
          relationToInput: 'EXTERNAL',
        }),
        source({
          id: 's2',
          hostname: 'suite.example',
          url: 'https://suite.example/tool/b',
          snippet: '제품',
          relationToInput: 'EXTERNAL',
        }),
        source({
          id: 's3',
          hostname: 'input.example',
          url: 'https://input.example/another-tool',
          snippet: '다른 제품',
        }),
      ],
      categories: [],
      model: 'test',
      promptVersion: 'research-v1',
    });
    expect(draft.identity.name.evidenceType).toBe('SINGLE_EXTERNAL');
    expect(draft.warnings).toContain('AMBIGUOUS_PRODUCT');
    expect(draft.warnings).toContain('SPARSE_FACTS');
    expect(draft.summary).toBeNull();
  });

  it('wire schema의 nullable sparse 응답과 검증기가 같은 anchor 계약을 따른다', () => {
    const schema = ProductResearchService.researchResponseFormat().json_schema.schema;
    expect(schema.required).toEqual(Object.keys(schema.properties));
    expect(schema.properties.summary.type).toEqual(['string', 'null']);
    expect(schema.properties.companyCandidate.type).toEqual(['object', 'null']);
    const raw = {
      name: 'Linear',
      nameAnchors: [{ sourceId: 's1', excerpt: 'Linear는 이슈' }],
      summary: null,
      summaryAnchors: [],
      categoryCandidates: [],
      features: [],
      tags: [],
      companyCandidate: null,
      alternativeCandidates: [],
      suggestedSlug: 'linear',
      warnings: [],
    };
    const input = {
      raw,
      originalUrl: 'https://linear.app/',
      sources: [source()],
      categories: [],
      model: 'test',
      promptVersion: 'research-v1',
    };
    expect(ProductResearchService.buildDraftValidator(input)).toMatchObject({
      summary: null,
      features: [],
      warnings: ['SPARSE_FACTS'],
    });
    expect(() => ProductResearchService.buildDraftValidator({ ...input, raw: { ...raw, summary: '설명' } })).toThrow(
      '근거'
    );
    expect(() => ProductResearchService.buildDraftValidator({ ...input, raw: { ...raw, nameAnchors: [] } })).toThrow(
      '근거'
    );
  });
  it('www가 있는 주소와 없는 주소의 출처 분류와 근거 표시가 같다', () => {
    const build = (originalUrl: string) => {
      const sources = normalizeResearchSources(
        [
          { title: 'Linear', url: 'https://support.linear.app/start', description: 'Linear는 이슈 트래킹 도구입니다' },
          { title: 'Linear', url: 'https://notlinear.app/', description: '빠르게 이슈를 관리합니다' },
          { title: 'Calendar', url: 'https://linear.app/products/calendar', description: '일정 안내' },
        ],
        new URL(originalUrl).hostname
      );
      const {
        sources: classified,
        identity,
        summary,
        features,
        warnings,
      } = ProductResearchService.buildDraftValidator({
        raw: llmPayload('s2'),
        originalUrl,
        sources,
        categories: [],
        model: 'test',
        promptVersion: 'research-v1',
      });
      return { classified, identity, summary, features, warnings };
    };
    const withWww = build('https://www.linear.app/');
    expect(withWww).toEqual(build('https://linear.app/'));
    expect(withWww.classified.map(item => item.relationToInput)).toEqual([
      'INPUT_HOST_MATCH',
      'EXTERNAL',
      'INPUT_HOST_MATCH',
    ]);
    expect(withWww.warnings).toContain('AMBIGUOUS_PRODUCT');
    expect(withWww.identity.name.evidenceType).toBe('INPUT_HOST');
  });

  describe('조사 대상의 이름', () => {
    type FeatureQuote = { excerpt: string; productName: string; url: string };
    const productScopes = (input: {
      name: string;
      originalUrl: string;
      title: string;
      identity: string;
      identityUrl?: string;
      quotes: FeatureQuote[];
    }) => {
      const payload = llmPayload();
      const draft = ProductResearchService.buildDraftValidator({
        raw: {
          ...payload,
          name: input.name,
          nameAnchors: [{ sourceId: 's1', excerpt: input.identity }],
          summary: null,
          summaryAnchors: [],
          features: input.quotes.map(({ excerpt, productName }, index) => ({
            ...payload.features[0],
            name: `기능 ${index}`,
            summary: '기능을 설명합니다.',
            anchors: [{ sourceId: `quote-${index}`, excerpt, productNames: [productName] }],
          })),
        },
        originalUrl: input.originalUrl,
        sources: [
          source({ url: input.identityUrl ?? input.originalUrl, title: input.title, snippet: input.identity }),
          ...input.quotes.map(({ excerpt, url }, index) => source({ id: `quote-${index}`, url, snippet: excerpt })),
        ].map(item => ({ ...item, extraSnippets: [], hostname: new URL(item.url).hostname })),
        categories: [],
        model: 'test',
        promptVersion: 'test',
      });
      return draft.features.map(feature => feature.anchors.map(anchor => anchor.productScope));
    };

    it.each([
      ['쏘카', 'https://www.socar.kr/', '차가 필요할 땐, 쏘카 | 카셰어링', 'https://www.socar.kr/'],
      ['당근', 'https://www.daangn.com/kr/', '당신 근처의 당근', 'https://www.daangn.com/kr/'],
      ['당근', 'https://www.daangn.com/', '당신 근처의 당근', 'https://www.daangn.com/kr'],
      ['잔디', 'https://www.jandi.com/', '협업툴 잔디(JANDI) - 업무용 메신저', 'https://www.jandi.com/'],
      ['홈택스', 'https://hometax.go.kr/', '국세청 홈택스', 'https://hometax.go.kr/'],
      ['채널톡', 'https://channel.io/ko', '올인원 AI 메신저 채널톡', 'https://channel.io/ko'],
      ['뱅크샐러드', 'https://banksalad.com/', '가계부, 자산관리, 뱅크샐러드', 'https://banksalad.com/'],
      ['쏘카', 'https://www.socar.kr/', '카셰어링 | 차가 필요할 땐, 쏘카', 'https://www.socar.kr/'],
      ['쏘카', 'https://www.socar.kr/', '카셰어링 - 차가 필요할 땐, 쏘카', 'https://www.socar.kr/'],
      ['쏘카', 'https://www.socar.kr/', '예약과 반납이 쉬운, 쏘카 | 카셰어링', 'https://www.socar.kr/'],
      ['쏘카', 'https://www.socar.kr/', '카셰어링 | 쏘카', 'https://www.socar.kr/'],
      ['뱅크샐러드', 'https://banksalad.com/', '가계부, 자산관리 | 뱅크샐러드', 'https://banksalad.com/'],
      ['스위트', 'https://suite.example/', '업무용 스위트: 메일, 캘린더, 문서', 'https://suite.example/'],
    ])('소개 문구가 앞에 온 홈 제목에서도 %s의 이름을 알아본다 (%s)', (name, originalUrl, title, identityUrl) => {
      const help = new URL('/help/intro', originalUrl).href;
      expect(
        productScopes({
          name,
          originalUrl,
          title,
          identityUrl,
          identity: `${name}은 생활을 돕는 서비스입니다.`,
          quotes: [{ excerpt: `${name}는 부름 서비스를 제공합니다.`, productName: name, url: help }],
        })
      ).toEqual([['TARGET']]);
    });

    it.each([
      ['https://hometax.go.kr/', 'go', 'hometax'],
      ['https://www.daangn.com/kr/', 'kr', 'daangn'],
      ['https://channel.io/ko', 'ko', 'channel'],
      ['https://shop.example.com.au/', 'com', 'example'],
      ['https://go.com/', 'com', 'go'],
    ])('%s에서 %s를 제품 이름으로 쓰지 않는다', (originalUrl, notName, hostName) => {
      const quote = (productName: string) => ({
        excerpt: `${productName} provides notifications.`,
        productName,
        url: new URL('/help/intro', originalUrl).href,
      });
      expect(
        productScopes({
          name: '알 수 없는 이름',
          originalUrl,
          title: '안내',
          identity: '여러 안내를 모았습니다.',
          quotes: [quote(notName), quote(hostName)],
        })
      ).toEqual([['UNCONFIRMED'], ['TARGET']]);
    });

    const scopeOf = (name: string, excerpt: string, productNames = [name]) => {
      const payload = llmPayload();
      const draft = ProductResearchService.buildDraftValidator({
        raw: {
          ...payload,
          name,
          nameAnchors: [{ sourceId: 's1', excerpt: `${name}는 유용한 서비스입니다.` }],
          summary: null,
          summaryAnchors: [],
          features: [
            {
              ...payload.features[0],
              name: '주요 기능',
              summary: '기능을 설명합니다.',
              anchors: [{ sourceId: 'quote', excerpt, productNames }],
            },
          ],
        },
        originalUrl: 'https://service.example/',
        sources: [
          source({ url: 'https://service.example/', title: name, snippet: `${name}는 유용한 서비스입니다.` }),
          source({ id: 'quote', url: 'https://service.example/help', title: '도움말', snippet: excerpt }),
        ].map(item => ({ ...item, extraSnippets: [], hostname: 'service.example' })),
        categories: [],
        model: 'test',
        promptVersion: 'test',
      });
      return [...draft.features, ...(draft.heldFeatures ?? [])][0]?.anchors[0]?.productScope;
    };

    it.each([
      ['Notion', 'Notion에서는 다른 사람과 쉽게 협업할 수 있어요.'],
      ['노션', '노션에서는 댓글을 남길 수 있습니다.'],
      ['노션', '노션에서도 댓글을 남길 수 있습니다.'],
      ['노션', '노션으로는 문서를 함께 쓸 수 있습니다.'],
      ['노션', '노션은 로그인하지 않은 사람도 댓글을 남기게 해 줍니다.'],
      ['노션', '노션은 확인하지 않은 알림을 모아 보여 줍니다.'],
      ['노션', '노션은 인터넷에 연결하지 않아도 문서를 엽니다.'],
      ['노션', '노션에서는 가입하지 않고 문서를 볼 수 있습니다.'],
      ['노션', '노션은 일정을 놓치지 않도록 미리 알려 줍니다.'],
      ['노션', '노션은 다른 사람이 볼 수 없는 개인 페이지를 제공합니다.'],
      ['노션', '노션은 사용되지 않는 파일을 찾아 줍니다.'],
      ['노션', '노션은 로그인하지 않은 사람도 쓸 수 있는 서비스입니다.'],
      ['노션', '노션은 광고가 없는 서비스입니다.'],
      ['노션', '노션은 로그인하지 않는 사람도 쓰는 서비스입니다.'],
      ['노션', '노션은 가입하지 않은 사람도 볼 수 있는 웹 페이지를 제공합니다.'],
      ['노션', '노션은 다른 사람이 볼 수 없는 비공개 메모 기능입니다.'],
      ['노션', '노션은 외부에서 볼 수 없는 비밀 채팅 기능을 제공합니다.'],
      ['노션', '노션은 할 일을 놓치지 않는 일정 관리 앱입니다.'],
      ['노션', '노션은 연결이 끊기지 않는 화상 회의 서비스를 제공합니다.'],
      ['노션', '노션은 인터넷이 없어도 쓸 수 있는 메모 앱입니다.'],
      ['노션', '노션은 쓰지 않는 파일을 정리할 수 있습니다.'],
      ['노션', '노션은 읽지 않은 메시지를 모아 보는 기능입니다.'],
      ['노션', '노션은 읽지 않은 메일 알림 서비스를 제공합니다.'],
      ['노션', '노션은 사용하지 않는 구독 정리 서비스입니다.'],
      ['노션', '노션은 사용하지 않는 계정을 찾아 주는 서비스를 제공합니다.'],
      ['런데이', '런데이는 초보자를 위한 달리기 코칭을 제공합니다.'],
      ['런데이', '런데이는 달리는 동안 심박수를 기록합니다.'],
      ['Notion', 'Notion supports several views, e.g. tables and boards.'],
      ['Notion', 'Notion from Notion Labs, Inc. supports comments.'],
      ['Notion', 'Notion imports tasks, notes, etc. from other apps.'],
    ])('%s의 기능을 설명한 문장을 대상의 근거로 쓴다 (%s)', (name, excerpt) => {
      expect(scopeOf(name, excerpt)).toBe('TARGET');
    });

    it.each([
      ['노션', '노션은 CSV 내보내기를 지원하지 않습니다.', undefined],
      ['노션', '노션에서는 CSV 내보내기를 제공하지 않아요.', undefined],
      ['노션', '노션에서는 CSV를 내보낼 수 없습니다.', undefined],
      ['노션', '노션으로는 CSV 내보내기가 불가능합니다.', undefined],
      ['노션', '노션은 CSV 내보내기를 지원하지 않는 서비스입니다.', undefined],
      ['노션', '노션은 오프라인 모드가 지원되지 않는 서비스입니다.', undefined],
      ['노션', '노션은 오프라인 모드가 제공되지 않는 서비스입니다.', undefined],
      ['노션', '노션은 오프라인 모드 지원이 되지 않는 서비스입니다.', undefined],
      ['노션', '노션은 오프라인 모드 사용이 되지 않는 서비스입니다.', undefined],
      ['노션', '노션은 오프라인 모드가 작동하지 않는 서비스입니다.', undefined],
      ['노션', '노션은 오프라인 모드가 안 되는 서비스입니다.', undefined],
      ['노션', '노션은 오프라인 모드 지원 안 되는 앱입니다.', undefined],
      ['노션', '노션은 CSV 내보내기가 안 됩니다.', undefined],
      ['노션', '노션은 오프라인에서 열리지 않는 웹 서비스입니다.', undefined],
      ['노션', '노션은 오프라인에서 저장되지 않는 메모 앱입니다.', undefined],
      ['노션', '노션은 오프라인에서 저장되지 않는 메모 앱을 제공합니다.', undefined],
      ['노션', '노션은 자동으로 정리되지 않는 이메일 서비스입니다.', undefined],
      ['노션', '노션은 오프라인에서 편집할 수 없는 웹 앱입니다.', undefined],
      ['노션', '노션은 오프라인에서 편집할 수 없는 협업용 웹 앱을 제공합니다.', undefined],
      ['노션', '노션은 파일을 내보내지 못하는 무료 버전입니다.', undefined],
      ['노션', '노션은 오프라인에서 열 수 없는 서비스를 제공합니다.', undefined],
      ['노션', '노션은 표를 인쇄하지 못하는 메모 앱이에요.', undefined],
      ['노션', '노션은 한국어로 번역되지 않은 영어 서비스입니다.', undefined],
      ['노션', '노션은 오프라인 저장이 안 되는 클라우드 메모 앱입니다.', undefined],
      ['노션', '노션은 오프라인 모드가 제공되지 않습니다.', undefined],
      ['노션', '노션은 외부 파일을 열 수 없는 웹 앱입니다.', undefined],
      ['노션', '노션은 인터넷 없이 쓸 수 없는 온라인 협업 도구입니다.', undefined],
      ['노션', '노션은 음성 메모를 녹음할 수 없습니다.', undefined],
      ['노션', '노션은 오프라인 편집이 허용되지 않는 기능입니다.', undefined],
      ['노션', '노션은 오프라인에서 쓸 수 없는 서비스입니다.', undefined],
      ['노션', '노션은 표를 내보내지 못하는 앱이에요.', undefined],
      ['노션', '노션은 로그인하지 않은 사람에게 댓글을 허용하지 않습니다.', undefined],
      ['노션', '노션은 데이터를 내보내지 않고 보관합니다.', undefined],
      ['노션', '에버노트와 달리 노션은 표를 지원합니다.', ['노션']],
      ['노션', '에버노트와는 달리 노션에서는 표를 쓸 수 있습니다.', ['노션']],
      ['노션', '노션과 달리 에버노트는 표를 지원합니다.', ['노션', '에버노트']],
      ['노션', '노션에서는 표를, 에버노트에서는 메모를 쓸 수 있습니다.', ['노션', '에버노트']],
      ['토스', '토스뱅크는 대출을 제공합니다.', undefined],
      ['토스', '토스뱅크에서는 대출을 받을 수 있습니다.', undefined],
      ['Notion', 'Notion does not support CSV export.', undefined],
      ['Notion', 'Notion supports tables. Calendar supports boards.', undefined],
      ['Notion', 'Notion integrates with Acme Inc. Calendar supports boards.', undefined],
    ])('%s의 지원을 확정하지 않는 문장은 확인이 필요하다 (%s)', (name, excerpt, productNames) => {
      expect(scopeOf(name, excerpt, productNames)).toBe('UNCONFIRMED');
    });

    it('이름과 같은 두 글자 경로는 요청한 제품으로 본다', () => {
      expect(
        productScopes({
          name: 'HR',
          originalUrl: 'https://suite.example/hr',
          title: 'HR by Suite',
          identity: 'HR is a people management app.',
          quotes: [
            { excerpt: 'HR tracks leave.', productName: 'HR', url: 'https://suite.example/hr/leave' },
            { excerpt: 'Suite sends invoices.', productName: 'Suite', url: 'https://suite.example/invoices' },
          ],
        })
      ).toEqual([['TARGET'], ['UNCONFIRMED']]);
    });

    describe.each([
      {
        store: 'Google Play',
        app: 'https://play.google.com/store/apps/details?id=viva.republica.toss',
        sameApp: 'https://play.google.com/store/apps/details?hl=ko&id=viva.republica.toss',
        otherApp: 'https://play.google.com/store/apps/details?id=com.kakaobank.channel',
        noApp: 'https://play.google.com/store/apps/details',
      },
      {
        store: 'Chrome 웹 스토어',
        app: 'https://chromewebstore.google.com/detail/toss/ddkjiahejlhfcafbddmgiahcphecmpfh',
        sameApp: 'https://chromewebstore.google.com/detail/ddkjiahejlhfcafbddmgiahcphecmpfh/reviews',
        otherApp: 'https://chromewebstore.google.com/detail/toss/abcdefghijklmnopabcdefghijklmnop',
        noApp: 'https://chromewebstore.google.com/category/extensions',
      },
    ])('$store의 앱', ({ app, sameApp, otherApp, noApp }) => {
      const scopeOfPages = (name: string, identityUrl: string, pages: string[]) =>
        productScopes({
          name,
          originalUrl: app,
          title: name,
          identityUrl,
          identity: `${name}는 유용한 앱입니다.`,
          quotes: pages.map(url => ({ excerpt: `${name}는 송금을 제공합니다.`, productName: name, url })),
        });

      it.each(['토스', 'Google'])('같은 앱 ID의 페이지만 %s의 기능 근거로 쓴다', name => {
        expect(scopeOfPages(name, app, [app, sameApp, otherApp, noApp])).toEqual([
          ['TARGET'],
          ['TARGET'],
          ['UNCONFIRMED'],
          ['UNCONFIRMED'],
        ]);
      });

      it('다른 앱의 페이지로는 조사 대상의 이름을 확정하지 않는다', () => {
        expect(scopeOfPages('토스', otherApp, [app])).toEqual([['UNCONFIRMED']]);
        expect(scopeOfPages('토스', sameApp, [app])).toEqual([['TARGET']]);
      });
    });

    it.each(['https://www.socar.kr/', 'https://www.socar.kr/ko'])(
      '이름을 확인해도 같은 사이트의 다른 제품 기능은 확인이 필요하다 (%s)',
      originalUrl => {
        expect(
          productScopes({
            name: '쏘카',
            originalUrl,
            title: '차가 필요할 땐, 쏘카',
            identity: '쏘카는 카셰어링 서비스입니다.',
            quotes: [
              {
                excerpt: '쏘카는 주차권을 판매합니다.',
                productName: '쏘카',
                url: 'https://www.socar.kr/products/modu-parking',
              },
              {
                excerpt: '모두의주차장은 주차권을 판매합니다.',
                productName: '모두의주차장',
                url: 'https://www.socar.kr/help/parking',
              },
              {
                excerpt: '쏘카와 모두의주차장을 연결합니다.',
                productName: '쏘카',
                url: 'https://www.socar.kr/products/modu-parking',
              },
            ],
          })
        ).toEqual([['UNCONFIRMED'], ['UNCONFIRMED'], ['UNCONFIRMED']]);
      }
    );

    it.each([
      ['Calendar', 'https://suite.example/', 'Suite: Mail, Calendar and Docs', 'https://suite.example/'],
      ['캘린더', 'https://suite.example/', '스위트: 메일, 캘린더, 문서', 'https://suite.example/'],
      ['메일', 'https://suite.example/', '스위트: 메일, 캘린더, 문서', 'https://suite.example/'],
      ['문서', 'https://suite.example/', '스위트 | 메일·캘린더·문서', 'https://suite.example/'],
      ['캘린더', 'https://suite.example/', '스위트 - 메일과 캘린더', 'https://suite.example/'],
      ['캘린더', 'https://suite.example/', '메일, 캘린더, 문서 | 스위트', 'https://suite.example/'],
      ['캘린더', 'https://suite.example/', '스위트 | 메일 및 캘린더', 'https://suite.example/'],
      ['캘린더', 'https://suite.example/', '스위트: 메일·캘린더', 'https://suite.example/'],
      ['문서', 'https://suite.example/', '스위트: 메일, 캘린더, 문서', 'https://suite.example/'],
      ['메일', 'https://suite.example/', '스위트: 메일, 캘린더', 'https://suite.example/'],
      ['쏘카', 'https://www.socar.kr/', '차가 필요할 땐, 쏘카', 'https://www.socar.kr/news/launch'],
      ['쏘카', 'https://www.socar.kr/', '카셰어링 안내', 'https://www.socar.kr/'],
      ['쏘카', 'https://www.socar.kr/', '차가 필요할 땐, 쏘카', 'https://blog.example/'],
    ])(
      '홈 제목이 대상으로 소개하지 않은 이름은 확인하지 않는다 (%s, %s, %s, %s)',
      (name, originalUrl, title, identityUrl) => {
        expect(
          productScopes({
            name,
            originalUrl,
            title,
            identityUrl,
            identity: `${name}는 유용한 서비스입니다.`,
            quotes: [
              {
                excerpt: `${name}는 알림을 제공합니다.`,
                productName: name,
                url: new URL('/help/alerts', originalUrl).href,
              },
            ],
          })
        ).toEqual([['UNCONFIRMED']]);
      }
    );
  });

  describe('회사·대안 후보의 웹사이트', () => {
    const anchors = [{ sourceId: 's1', excerpt: 'Linear는 이슈' }];
    const build = (website: unknown, candidateAnchors = anchors) =>
      ProductResearchService.buildDraftValidator({
        raw: {
          ...llmPayload(),
          companyCandidate: { name: 'Linear Orbit', website, anchors: candidateAnchors },
          alternativeCandidates: [
            { name: 'Jira', website, anchors: candidateAnchors },
            { name: 'Asana', website: 'https://asana.com/ko?ref=1', anchors },
          ],
        },
        originalUrl: 'https://linear.app/',
        sources: [source()],
        categories: [],
        model: 'test',
        promptVersion: 'research-v1',
      });

    it.each([
      ['www.atlassian.com/jira', 'https://www.atlassian.com/jira'],
      ['linear.app', 'https://linear.app/'],
      ['https://trello.com', 'https://trello.com'],
      [
        'https://apps.example/listing/project-management-for-large-teams',
        'https://apps.example/listing/project-management-for-large-teams',
      ],
    ])('%s은 열 수 있는 주소로 남긴다', (website, expected) => {
      const draft = build(website);
      expect(draft.companyCandidate).toEqual({ name: 'Linear Orbit', website: expected, anchors });
      expect(draft.alternativeCandidates).toEqual([
        { name: 'Jira', website: expected, anchors },
        { name: 'Asana', website: 'https://asana.com/ko?ref=1', anchors },
      ]);
      expect(draft.features).toHaveLength(1);
    });

    it.each([
      'Atlassian Jira',
      'N/A',
      '없음',
      'javascript:alert(1)',
      'ftp://atlassian.com/jira',
      'localhost/jira',
      'jira.internal',
      'jira.internal.',
      '10.0.0.1/jira',
      '0.0.0.0',
      '2130706433',
      '[::ffff:7f00:1]/jira',
      'user:secret@atlassian.com',
      'editor@atlassian.com',
    ])('쓸 수 없는 주소 %s은 비우고 후보 이름과 나머지 초안을 남긴다', website => {
      const draft = build(website);
      expect(draft.identity.name.value).toBe('Linear');
      expect(draft.features).toHaveLength(1);
      expect(draft.companyCandidate).toEqual({ name: 'Linear Orbit', website: undefined, anchors });
      expect(draft.alternativeCandidates).toEqual([
        { name: 'Jira', website: undefined, anchors },
        { name: 'Asana', website: 'https://asana.com/ko?ref=1', anchors },
      ]);
    });

    it('주소를 비우더라도 출처에 없는 인용문은 거절한다', () => {
      expect(() => build('Atlassian Jira', [{ sourceId: 's1', excerpt: '출처에 없는 설명' }])).toThrow(
        '발췌가 출처에 존재하지 않습니다.'
      );
    });

    it.each([12, true, ['https://linear.app/'], { url: 'https://linear.app/' }])(
      '문자열이 아닌 주소 %j은 거절한다',
      website => {
        expect(() => build(website)).toThrow('companyCandidate.website가 유효하지 않습니다.');
      }
    );
  });

  it.each([
    { summary: 42 },
    { categoryCandidates: {} },
    { tags: '협업' },
    { warnings: ['VERIFIED_OFFICIAL'] },
    { extraFacts: 'unsupported' },
    { features: [{ ...llmPayload().features[0], emoji: 'x'.repeat(31) }] },
    { alternativeCandidates: null },
    { alternativeCandidates: [null] },
    { nameAnchors: Array.from({ length: 6 }, () => ({ sourceId: 's1', excerpt: 'Linear는 이슈' })) },
    { features: [{ ...llmPayload().features[0], unsupported: true }] },
    { companyCandidate: { name: 'Linear', website: 12, anchors: [{ sourceId: 's1', excerpt: 'Linear는 이슈' }] } },
    { categoryCandidates: [{ reason: '후보' }] },
  ])('schema 밖의 wire 값은 sparse 성공으로 숨기지 않고 거절한다: %j', changes => {
    expect(() =>
      ProductResearchService.buildDraftValidator({
        raw: { ...llmPayload(), ...changes },
        originalUrl: 'https://linear.app/',
        sources: [source()],
        categories: [],
        model: 'test',
        promptVersion: 'research-v1',
      })
    ).toThrow();
  });
});

describe('ProductResearchService.requestResearch', () => {
  function requestDeps(existing: { requestKey: string } | null = null, created: unknown = null) {
    return {
      findByRequestKey: vi.fn(async (requestKey: string) => (existing?.requestKey === requestKey ? existing : null)),
      createPendingJob: vi.fn().mockResolvedValue(created),
    };
  }

  it('returns the same job for the same requestId and the URL stored by the research mutation', async () => {
    const existing = {
      id: 'job-1',
      requestKey: 'request:e7f8a1b2c3d4412a9b0c1d2e3f4a5b6c',
      officialUrl: 'https://linear.app/features',
    };
    const deps = {
      jobRepository: requestDeps(existing, null),
      searchClient: { search: vi.fn() },
      llm: { getModel: vi.fn(), complete: vi.fn() },
    };
    const service = new ProductResearchService();
    const first = await service.requestResearch(
      { requestId: 'e7f8a1b2c3d4412a9b0c1d2e3f4a5b6c', officialUrl: 'https://linear.app/features//' },
      // @ts-expect-error focused dependency shape
      deps
    );
    expect(first.job).toBe(existing);
    expect(first.queued).toBe(false);
    expect(deps.jobRepository.findByRequestKey).toHaveBeenCalledWith('request:e7f8a1b2c3d4412a9b0c1d2e3f4a5b6c');
    expect(deps.jobRepository.createPendingJob).not.toHaveBeenCalled();
  });

  it('creates a new job for a new requestId even with the same URL', async () => {
    const created = {
      id: 'job-2',
      requestKey: 'request:f1e2d3c4b5a44127890abcdef1234567',
      officialUrl: 'https://linear.app/',
    };
    const existing = {
      ...created,
      id: 'job-1',
      requestKey: 'request:e7f8a1b2c3d4412a9b0c1d2e3f4a5b6c',
    };
    const deps = {
      jobRepository: requestDeps(existing, created),
      searchClient: { search: vi.fn() },
      llm: { getModel: vi.fn(), complete: vi.fn() },
    };
    const service = new ProductResearchService();
    const result = await service.requestResearch(
      { requestId: 'f1e2d3c4b5a44127890abcdef1234567', officialUrl: 'https://linear.app/' },
      // @ts-expect-error focused dependency shape
      deps
    );
    expect(result.job).toBe(created);
    expect(result.queued).toBe(true);
    expect(deps.jobRepository.createPendingJob).toHaveBeenCalledWith({
      requestKey: 'request:f1e2d3c4b5a44127890abcdef1234567',
      officialUrl: 'https://linear.app/',
    });
  });

  it('recovers a raced duplicate insert as deduped', async () => {
    const raced = {
      id: 'job-9',
      requestKey: 'request:aa11bb22cc334d5599aa11bb22cc3344',
      officialUrl: 'https://linear.app/',
    };
    const confinedError = Object.assign(new Error('duplicate key value violates unique constraint'), {
      code: '23505',
    });
    const deps = {
      jobRepository: {
        findByRequestKey: requestDeps(raced).findByRequestKey.mockResolvedValueOnce(null),
        createPendingJob: vi.fn().mockRejectedValueOnce(confinedError),
      },
      searchClient: { search: vi.fn() },
      llm: { getModel: vi.fn(), complete: vi.fn() },
    };
    const service = new ProductResearchService();
    const result = await service.requestResearch(
      { requestId: 'aa11bb22cc334d5599aa11bb22cc3344', officialUrl: 'https://linear.app/' },
      // @ts-expect-error focused dependency shape
      deps
    );
    expect(result.job).toBe(raced);
    expect(result.queued).toBe(false);
  });

  it('creates a new pending job for failed retry and keeps the terminal id different', async () => {
    const failed = { id: 'job-old', status: 'failed', officialUrl: 'https://linear.app/' };
    const created = { id: 'job-new', status: 'pending', officialUrl: 'https://linear.app/' };
    const deps = {
      jobRepository: {
        findById: vi.fn().mockResolvedValue(failed),
        createPendingJob: vi.fn().mockResolvedValue(created),
      },
      searchClient: { search: vi.fn() },
      llm: { getModel: vi.fn(), complete: vi.fn() },
    };
    const service = new ProductResearchService();
    const result = await service.retryFailedResearch(
      'job-old',
      // @ts-expect-error focused dependency shape
      deps,
      '1234567812344abc9012345678abcdef'
    );
    expect(result.job).toBe(created);
    expect(result.deduped).toBe(false);
    expect(deps.jobRepository.createPendingJob).toHaveBeenCalledWith({
      requestKey: 'request:1234567812344abc9012345678abcdef',
      officialUrl: 'https://linear.app/',
      retryOfJobId: 'job-old',
    });
  });

  it('returns the existing job as deduped when retry collides on request_key', async () => {
    const failed = { id: 'job-old', status: 'failed', officialUrl: 'https://linear.app/' };
    const raced = {
      id: 'job-existing',
      requestKey: 'request:feedfacebeef4d5e8021c0ffee123456',
      status: 'pending',
      officialUrl: 'https://linear.app/',
      retryOfJobId: 'job-old',
    };
    const confinedError = Object.assign(new Error('duplicate key value violates unique constraint'), {
      code: '23505',
    });
    const deps = {
      jobRepository: {
        findById: vi.fn().mockResolvedValue(failed),
        findByRequestKey: requestDeps(raced).findByRequestKey,
        createPendingJob: vi.fn().mockRejectedValueOnce(confinedError),
      },
      searchClient: { search: vi.fn() },
      llm: { getModel: vi.fn(), complete: vi.fn() },
    };
    const service = new ProductResearchService();
    const result = await service.retryFailedResearch(
      'job-old',
      // @ts-expect-error focused dependency shape
      deps,
      'feedfacebeef4d5e8021c0ffee123456'
    );
    expect(result.job).toBe(raced);
    expect(result.deduped).toBe(true);
    expect(deps.jobRepository.findByRequestKey).toHaveBeenCalledWith('request:feedfacebeef4d5e8021c0ffee123456');
  });

  it('rejects a retry request_key collision whose job URL differs from the failed job', async () => {
    const failed = { id: 'job-old', status: 'failed', officialUrl: 'https://linear.app/' };
    const raced = {
      id: 'job-existing',
      requestKey: 'request:feedfacebeef4d5e8021c0ffee123456',
      status: 'pending',
      officialUrl: 'https://notion.so/',
    };
    const confinedError = Object.assign(new Error('duplicate key value violates unique constraint'), {
      code: '23505',
    });
    const deps = {
      jobRepository: {
        findById: vi.fn().mockResolvedValue(failed),
        findByRequestKey: requestDeps(raced).findByRequestKey,
        createPendingJob: vi.fn().mockRejectedValueOnce(confinedError),
      },
      searchClient: { search: vi.fn() },
      llm: { getModel: vi.fn(), complete: vi.fn() },
    };
    const service = new ProductResearchService();
    await expect(
      service.retryFailedResearch(
        'job-old',
        // @ts-expect-error focused dependency shape
        deps,
        'feedfacebeef4d5e8021c0ffee123456'
      )
    ).rejects.toMatchObject({ code: 'IDEMPOTENCY_KEY_CONFLICT' });
    expect(deps.jobRepository.findByRequestKey).toHaveBeenCalledWith('request:feedfacebeef4d5e8021c0ffee123456');
  });

  it('rejects a mismatched officialUrl for the same requestId without creating a job', async () => {
    const existing = {
      id: 'job-1',
      requestKey: 'request:e7f8a1b2c3d4412a9b0c1d2e3f4a5b6c',
      officialUrl: 'https://linear.app/',
    };
    const deps = {
      jobRepository: requestDeps(existing, null),
      searchClient: { search: vi.fn() },
      llm: { getModel: vi.fn(), complete: vi.fn() },
    };
    const service = new ProductResearchService();
    await expect(
      service.requestResearch(
        { requestId: 'e7f8a1b2c3d4412a9b0c1d2e3f4a5b6c', officialUrl: 'https://notion.so/' },
        // @ts-expect-error focused dependency shape
        deps
      )
    ).rejects.toMatchObject({ code: 'IDEMPOTENCY_KEY_CONFLICT' });
    expect(deps.jobRepository.createPendingJob).not.toHaveBeenCalled();
    expect(deps.jobRepository.findByRequestKey).toHaveBeenCalledWith('request:e7f8a1b2c3d4412a9b0c1d2e3f4a5b6c');
  });

  it('rejects a mismatched officialUrl on a raced duplicate insert', async () => {
    const raced = {
      id: 'job-9',
      requestKey: 'request:aa11bb22cc334d5599aa11bb22cc3344',
      officialUrl: 'https://linear.app/',
    };
    const confinedError = Object.assign(new Error('duplicate key value violates unique constraint'), {
      code: '23505',
    });
    const deps = {
      jobRepository: {
        findByRequestKey: requestDeps(raced).findByRequestKey.mockResolvedValueOnce(null),
        createPendingJob: vi.fn().mockRejectedValueOnce(confinedError),
      },
      searchClient: { search: vi.fn() },
      llm: { getModel: vi.fn(), complete: vi.fn() },
    };
    const service = new ProductResearchService();
    await expect(
      service.requestResearch(
        { requestId: 'aa11bb22cc334d5599aa11bb22cc3344', officialUrl: 'https://notion.so/' },
        // @ts-expect-error focused dependency shape
        deps
      )
    ).rejects.toMatchObject({ code: 'IDEMPOTENCY_KEY_CONFLICT' });
  });

  it.each([false, true])('rejects a retry job’s request ID for a fresh search (insert race: %s)', async raced => {
    const requestId = 'aa11bb22cc334d5599aa11bb22cc3344';
    const officialUrl = 'https://linear.app/';
    const existing = { requestKey: `request:${requestId}`, officialUrl, retryOfJobId: 'job-old' };
    const jobRepository = requestDeps(existing);
    if (raced) {
      jobRepository.findByRequestKey.mockResolvedValueOnce(null);
      jobRepository.createPendingJob.mockRejectedValueOnce(Object.assign(new Error('duplicate'), { code: '23505' }));
    }
    const service = new ProductResearchService();
    await expect(
      service.requestResearch({ requestId, officialUrl }, {
        jobRepository,
        searchClient: { search: vi.fn() },
        llm: { getModel: vi.fn(), complete: vi.fn() },
      } as never)
    ).rejects.toMatchObject({ code: 'IDEMPOTENCY_KEY_CONFLICT' });
  });

  it('returns the terminal job as deduped when retry targets a non-failed job', async () => {
    const terminal = { id: 'job-done', status: 'completed', officialUrl: 'https://linear.app/' };
    const deps = {
      jobRepository: {
        findById: vi.fn().mockResolvedValue(terminal),
        createPendingJob: vi.fn(),
      },
      searchClient: { search: vi.fn() },
      llm: { getModel: vi.fn(), complete: vi.fn() },
    };
    const service = new ProductResearchService();
    const result = await service.retryFailedResearch(
      'job-done',
      // @ts-expect-error focused dependency shape
      deps,
      '1234567812344abc9012345678abcdef'
    );
    expect(result.job).toBe(terminal);
    expect(result.deduped).toBe(true);
    expect(deps.jobRepository.createPendingJob).not.toHaveBeenCalled();
  });

  it('표준 UUID v4를 request 네임스페이스에 저장하고 누락된 ID는 거절한다', async () => {
    const deps = {
      jobRepository: requestDeps(null, { id: 'new' }),
      searchClient: { search: vi.fn() },
      llm: { getModel: vi.fn(), complete: vi.fn() },
    };
    const service = new ProductResearchService();
    const requestId = 'a2f7c964-582e-4971-932e-9ae7e8c4b107';
    // @ts-expect-error focused dependency shape
    await service.requestResearch({ requestId, officialUrl: 'https://example.com:8443/tool///' }, deps);
    expect(deps.jobRepository.createPendingJob).toHaveBeenCalledWith({
      requestKey: `request:${requestId}`,
      officialUrl: 'https://example.com:8443/tool/',
    });
    // @ts-expect-error intentionally missing required requestId
    await expect(service.requestResearch({ officialUrl: 'https://example.com/tool' }, deps)).rejects.toMatchObject({
      code: 'product/invalid-args',
    });
  });

  it('rejects invalid request ids', async () => {
    const deps = {
      jobRepository: requestDeps(null, null),
      searchClient: { search: vi.fn() },
      llm: { getModel: vi.fn(), complete: vi.fn() },
    };
    const service = new ProductResearchService();
    await expect(
      service.requestResearch(
        { requestId: 'bad id!', officialUrl: 'https://linear.app/' },
        // @ts-expect-error focused dependency shape
        deps
      )
    ).rejects.toThrow();
    expect(deps.jobRepository.createPendingJob).not.toHaveBeenCalled();
  });
});

describe('ProductResearchService.executeResearch', () => {
  function stableFixture(
    overrides: {
      searchResults?: Array<{ title: string; url: string; description: string; extraSnippets?: string[] }>;
      payload?: Record<string, unknown>;
    } = {}
  ) {
    const searchResults = overrides.searchResults ?? [
      { title: 'Linear 공식', url: 'https://linear.app/', description: 'Linear는 이슈 트래킹 도구입니다' },
      { title: '외부 리뷰 A', url: 'https://a.example/review', description: 'Linear는 이슈 트래킹 도구입니다' },
      { title: '외부 리뷰 B', url: 'https://b.example/review', description: '빠르게 이슈를 관리합니다' },
    ];
    const payload = overrides.payload ?? llmPayload('s3');
    const sources = normalizeResearchSources(
      searchResults.map(result => ({
        title: result.title,
        url: result.url,
        description: result.description,
        extraSnippets: result.extraSnippets ?? [],
      })),
      'linear.app'
    );
    const sourceById = new Map(sources.map(source => [source.id, source]));
    return { searchResults, payload, sources, sourceById };
  }

  function executeDeps(fixture: ReturnType<typeof stableFixture>, llmOverrides: Record<string, unknown> = {}) {
    return {
      jobRepository: {
        claimJob: vi.fn().mockResolvedValue({
          claimed: true,
          job: { id: 'job-1', officialUrl: 'https://linear.app/' },
        }),
        saveSearchSnapshot: vi.fn().mockResolvedValue(true),
        failJob: vi.fn().mockResolvedValue(null),
        retryJobLease: vi.fn().mockResolvedValue(null),
        completeJob: vi.fn().mockImplementation(async (input: { result: unknown }) => input.result),
      },
      categoryRepository: { findAll: vi.fn().mockResolvedValue([]) },
      searchClient: {
        search: vi.fn<ProductResearchWebSearch['search']>(async () => ({ ok: true, results: fixture.searchResults })),
      },
      llm: {
        getModel: vi.fn().mockResolvedValue('test-model'),
        complete: vi.fn().mockResolvedValue(JSON.stringify(fixture.payload)),
        ...llmOverrides,
      },
    };
  }

  it.each([
    {
      companyExcerpt: 'Developed by Linear Orbit Inc.',
      officialUrl: 'https://linear.app/',
      unrelated: {
        title: 'Privacy policy',
        url: 'https://linear.app/docs/privacy',
        description: 'We share personal information with service providers.',
      },
      expectedProduct: null,
    },
    {
      companyExcerpt: 'Linear Orbit Inc.가 운영하는 이슈 추적 도구입니다.',
      officialUrl: 'https://linear.app/',
      unrelated: {
        title: 'Privacy policy',
        url: 'https://linear.app/docs/privacy',
        description: 'You can contact our privacy team for help.',
      },
      expectedProduct: null,
    },
    {
      companyExcerpt: 'Developed by Linear Orbit Inc.',
      officialUrl: 'https://linear.app/products/issues',
      unrelated: {
        title: 'Calendar',
        url: 'https://linear.app/products/calendar',
        description: 'Calendar lets you schedule meetings.',
      },
      expectedProduct: 'issues',
    },
  ])(
    '$unrelated.url 발췌가 기능 근거를 대신하지 않으며 나머지 검색에서 찾은 자료를 보존한다',
    async ({ companyExcerpt, officialUrl, unrelated, expectedProduct }) => {
      const homepage = {
        title: 'Linear 공식',
        url: officialUrl,
        description: 'Linear는 이슈 트래킹 도구입니다',
        extraSnippets: [companyExcerpt],
      };
      const docs = {
        title: 'Linear 이슈 관리',
        url: 'https://linear.app/docs/issues',
        description: '빠르게 이슈를 관리합니다',
      };
      const deps = executeDeps(stableFixture({ payload: llmPayload('s2') }));
      deps.jobRepository.claimJob.mockResolvedValue({
        claimed: true,
        job: { id: 'job-1', officialUrl },
      });
      const search = deps.searchClient.search
        .mockReset()
        .mockResolvedValueOnce({ ok: true, results: [homepage, unrelated] })
        .mockResolvedValueOnce({ ok: false, code: 'TIMEOUT' })
        .mockImplementation(async (query: string) => ({
          ok: true,
          results: query.startsWith('site:linear.app ') && /help|documentation/u.test(query) ? [docs] : [],
        }));

      // @ts-expect-error focused dependency shape
      const result = await new ProductResearchService().executeResearch('job-1', deps, 'lease-1');

      expect(search).toHaveBeenCalledTimes(5);
      expect(search.mock.calls.map(([, count]) => count)).toEqual([5, 5, 5, 5, 5]);
      expect(search.mock.calls[4]?.[0]).toMatch(/^site:linear\.app .*(?:help|documentation)/u);
      if (expectedProduct) expect(search.mock.calls[4]?.[0]).toContain(expectedProduct);
      expect(result).toMatchObject({
        sources: [
          { id: 's1', url: homepage.url, snippet: homepage.description, extraSnippets: homepage.extraSnippets },
          { id: 's2', url: docs.url, snippet: docs.description },
          { id: 's3', url: unrelated.url, snippet: unrelated.description },
        ],
        features: [{ anchors: [{ sourceId: 's2', excerpt: docs.description }] }],
        warnings: expect.arrayContaining(['PARTIAL_SEARCH_FAILURE']),
      });
    }
  );

  it.each([
    ['회사 발췌 없음', [], [], null],
    [
      '회사 발췌가 외부 호스트에만 있음',
      [],
      [{ title: 'Linear review', url: 'https://example.net/', description: 'Developed by Linear Orbit Inc.' }],
      null,
    ],
    [
      '기능 발췌를 이미 확보함',
      ['Developed by Linear Orbit Inc.'],
      [{ title: 'Issue docs', url: 'https://linear.app/docs/issues', description: 'Create and assign issues.' }],
      null,
    ],
    ['공식 홈페이지 설명에 기능 발췌가 있음', ['Developed by Linear Orbit Inc.', '빠르게 이슈를 관리합니다'], [], null],
    [
      '이름만 비슷한 외부 출처에만 회사 발췌가 있음',
      [],
      [{ title: 'Linear review', url: 'https://notlinear.app/', description: 'Developed by Linear Orbit Inc.' }],
      null,
      'https://www.linear.app/',
    ],
    ['기존 서비스 재조사', ['Developed by Linear Orbit Inc.'], [], 'product-1'],
  ] as const)(
    '%s이면 기존 회사 검색을 유지한다',
    async (_case, extraSnippets, otherSources, refreshProductId, officialUrl: string = 'https://linear.app/') => {
      const payload = { ...llmPayload(), summary: null, summaryAnchors: [], features: [] };
      const deps = executeDeps(stableFixture({ payload }));
      deps.jobRepository.claimJob.mockResolvedValue({
        claimed: true,
        job: { id: 'job-1', officialUrl, refreshProductId },
      });
      deps.searchClient.search.mockReset().mockResolvedValue({
        ok: true,
        results: [
          {
            title: 'Linear',
            url: officialUrl,
            description: 'Linear는 이슈 트래킹 도구입니다',
            extraSnippets: [...extraSnippets],
          },
          ...otherSources,
        ],
      });

      // @ts-expect-error focused dependency shape
      await new ProductResearchService().executeResearch('job-1', deps, 'lease-1');

      expect(deps.searchClient.search).toHaveBeenCalledTimes(5);
      expect(deps.searchClient.search.mock.calls[4]?.[0]).toBe('linear.app 회사 소개');
      expect(deps.jobRepository.completeJob).toHaveBeenCalledTimes(1);
    }
  );

  it.each(['https://linear.app/', 'https://www.linear.app/'])(
    '%s로 조사하면 하위 호스트의 회사 발췌를 보고 도움말을 찾는다',
    async officialUrl => {
      const payload = { ...llmPayload(), summary: null, summaryAnchors: [], features: [] };
      const deps = executeDeps(stableFixture({ payload }));
      deps.jobRepository.claimJob.mockResolvedValue({ claimed: true, job: { id: 'job-1', officialUrl } });
      deps.searchClient.search.mockReset().mockResolvedValue({
        ok: true,
        results: [
          { title: 'Linear', url: officialUrl, description: 'Linear는 이슈 트래킹 도구입니다' },
          { title: 'News', url: 'https://news.linear.app/', description: 'Developed by Linear Orbit Inc.' },
        ],
      });

      // @ts-expect-error focused dependency shape
      await new ProductResearchService().executeResearch('job-1', deps, 'lease-1');

      expect(deps.searchClient.search.mock.calls[4]?.[0]).toBe('site:linear.app help documentation features');
    }
  );

  it.each([
    ['https://www.kakaocorp.com/page/service/service/KakaoTalk', 'kakaocorp.com', 'KakaoTalk'],
    ['https://www.adobe.com/products/photoshop.html', 'adobe.com', 'photoshop'],
    ['https://www.adobe.com/kr/products/xd/features.html', 'adobe.com', 'xd'],
    ['https://workspace.google.com/products/calendar/', 'workspace.google.com', 'calendar'],
    ['https://www.example.com/ko-kr/project-planner/overview', 'example.com', 'project planner'],
    ['https://www.example.com/%EC%B9%B4%EC%B9%B4%EC%98%A4%ED%86%A1', 'example.com', '카카오톡'],
  ])('%s의 사이트 안 검색과 기능·요금 검색에 제품 이름을 넣는다', (url, host, product) => {
    expect(ProductResearchService.buildQueries(new URL(url).hostname, url)).toEqual([
      `${host} 공식 사이트`,
      `site:${host} ${product}`,
      `${url} 서비스 소개 기능`,
      `${host} ${product} pricing features`,
      `${host} 회사 소개`,
    ]);
  });

  it.each([
    ['https://notion.so/', 'notion.so'],
    ['https://www.canva.com/ko_kr/', 'canva.com'],
    ['https://example.com/en/index.html', 'example.com'],
    ['https://example.com/products', 'example.com'],
    ['https://example.com/12345', 'example.com'],
    ['https://apps.apple.com/kr/app/toss/id839333328', 'apps.apple.com'],
    ['https://play.google.com/store/apps/details', 'play.google.com'],
  ])('%s의 검색어에는 경로 조각을 붙이지 않는다', (url, host) => {
    expect(ProductResearchService.buildQueries(new URL(url).hostname, url)).toEqual([
      `${host} 공식 사이트`,
      `site:${host} ${host}`,
      `${url} 서비스 소개 기능`,
      `${host} pricing features`,
      `${host} 회사 소개`,
    ]);
  });

  it.each([
    ['https://play.google.com/store/apps/details?id=viva.republica.toss', 'play.google.com', 'viva.republica.toss'],
    [
      'https://chromewebstore.google.com/detail/ublock-origin-lite/ddkjiahejlhfcafbddmgiahcphecmpfh',
      'chromewebstore.google.com',
      'ddkjiahejlhfcafbddmgiahcphecmpfh',
    ],
  ])('%s의 모든 검색어가 스토어가 아니라 그 앱을 가리킨다', (url, host, appId) => {
    expect(ProductResearchService.buildQueries(host, url)).toEqual([
      `${host} ${appId} 공식 사이트`,
      `site:${host} ${appId}`,
      `${url} 서비스 소개 기능`,
      `${host} ${appId} pricing features`,
      `${host} ${appId} 회사 소개`,
    ]);
  });

  it('회사 사이트 안의 제품은 도움말 검색도 그 제품으로 좁히고 다섯 번만 검색한다', async () => {
    const officialUrl = 'https://www.kakaocorp.com/page/service/service/KakaoTalk';
    const payload = { ...llmPayload(), summary: null, summaryAnchors: [], features: [] };
    const deps = executeDeps(stableFixture({ payload }));
    deps.jobRepository.claimJob.mockResolvedValue({ claimed: true, job: { id: 'job-1', officialUrl } });
    deps.searchClient.search.mockReset().mockResolvedValue({
      ok: true,
      results: [
        {
          title: '카카오',
          url: officialUrl,
          description: 'Linear는 이슈 트래킹 도구입니다',
          extraSnippets: ['Developed by Kakao Corp.'],
        },
      ],
    });

    // @ts-expect-error focused dependency shape
    await new ProductResearchService().executeResearch('job-1', deps, 'lease-1');

    expect(deps.searchClient.search).toHaveBeenCalledTimes(5);
    expect(deps.searchClient.search.mock.calls[4]?.[0]).toBe(
      'site:kakaocorp.com help documentation features KakaoTalk'
    );
  });

  it('후속 검색의 같은 출처 발췌를 실제 프롬프트와 검증된 초안에 함께 보존한다', async () => {
    const fixture = stableFixture({ payload: llmPayload() });
    const deps = executeDeps(fixture);
    const label = '제품 운영: "업무 도구"';
    deps.categoryRepository.findAll.mockResolvedValue([{ id: 'category-fixture', labelKo: label }]);
    deps.searchClient.search.mockReset();
    deps.searchClient.search
      .mockResolvedValueOnce({
        ok: true,
        results: [{ title: 'Linear 공식', url: 'https://linear.app/', description: '' }],
      })
      .mockResolvedValueOnce({
        ok: true,
        results: [
          {
            title: 'Linear 후속',
            url: 'https://linear.app/#features',
            description: 'Linear는 이슈 트래킹 도구입니다',
            extraSnippets: ['빠르게 이슈를 관리합니다', '빠르게 이슈를 관리합니다'],
          },
        ],
      })
      .mockResolvedValue({ ok: true, results: [] });

    // @ts-expect-error focused dependency shape
    const result = await new ProductResearchService().executeResearch('job-1', deps, 'lease-1');

    expect(deps.searchClient.search).toHaveBeenCalledTimes(5);
    expect(deps.llm.complete).toHaveBeenCalledTimes(1);
    const calls = deps.llm.complete.mock.calls as unknown as Array<[string, string]>;
    const prompt = JSON.parse(calls[0][1].split('\n반드시 JSON 객체 하나만 출력하십시오.')[0]);
    expect(calls[0][0]).not.toContain(label);
    expect(prompt.categoryOptions).toEqual([{ id: 'category-fixture', label }]);
    expect(prompt.sources).toEqual([
      {
        id: 's1',
        title: 'Linear 공식',
        url: 'https://linear.app/',
        hostname: 'linear.app',
        snippet: 'Linear는 이슈 트래킹 도구입니다',
        extraSnippets: ['빠르게 이슈를 관리합니다'],
        relationToInput: 'INPUT_HOST_MATCH',
      },
    ]);
    expect(result).toMatchObject({
      sources: prompt.sources,
      identity: {
        name: {
          value: 'Linear',
          anchors: [{ sourceId: 's1', excerpt: 'Linear는 이슈' }],
        },
      },
      features: [{ anchors: [{ sourceId: 's1', excerpt: '빠르게 이슈를 관리합니다' }] }],
      sourceSnapshotHash: hashSourceSnapshot(prompt.sources),
    });
    expect(deps.jobRepository.completeJob).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        jobId: 'job-1',
        leaseToken: 'lease-1',
        result,
      })
    );
    expect(deps.jobRepository.failJob).not.toHaveBeenCalled();
  });

  it('최초 조사 응답에서 출처 비교 목록이 누락되면 검토가 끝난 초안을 저장하지 않는다', async () => {
    const payload = llmPayload();
    const feature = {
      ...payload.features[0],
      anchors: [{ sourceId: 's3', excerpt: '빠르게 이슈를 관리합니다' }],
      sourceComparisons: undefined,
    };
    const deps = executeDeps(stableFixture({ payload: { ...payload, features: [feature] } }));

    // @ts-expect-error focused dependency shape
    await new ProductResearchService().executeResearch('job-1', deps, 'lease-1');

    expect(deps.jobRepository.completeJob).not.toHaveBeenCalled();
    expect(deps.jobRepository.failJob).toHaveBeenCalledWith(
      expect.objectContaining({
        errorCode: 'INVALID_GENERATION',
        errorMessage: expect.stringContaining('features[0].sourceComparisons'),
      })
    );
  });

  it.each([
    ['두 출처가 있는 최초 조사', null, 2],
    ['한 출처만 있는 최초 조사', null, 1],
    ['기존 서비스 기능 재조사', 'product-1', 2],
  ] as const)('%s에서 원래 검색 횟수로 수집한 근거만 비교한다', async (_description, refreshProductId, sourceCount) => {
    const free = 'Linear includes CSV export at no charge on the Business plan.';
    const paid = 'Linear does not offer free CSV export on the Business plan.';
    const anchors = [
      { sourceId: 's1', excerpt: free, productNames: ['Linear'] },
      { sourceId: 's2', excerpt: paid, productNames: ['Linear'] },
    ];
    const fixture = stableFixture({
      searchResults: [
        { title: 'Linear', url: 'https://linear.app/', description: free },
        { title: 'Linear pricing', url: 'https://linear.app/pricing', description: paid },
      ].slice(0, sourceCount),
      payload: {
        ...llmPayload(),
        nameAnchors: [{ sourceId: 's1', excerpt: 'Linear' }],
        summary: null,
        summaryAnchors: [],
        features: [
          {
            name: 'CSV export',
            summary: 'Export data as CSV.',
            anchors: [anchors[0]],
            scopeAnchors: [],
            sourceComparisons: sourceCount === 2 ? [{ kind: 'CONFLICT', anchors }] : [],
          },
        ],
      },
    });
    const deps = executeDeps(fixture);
    deps.jobRepository.claimJob.mockResolvedValue({
      claimed: true,
      job: { id: 'job-1', officialUrl: 'https://linear.app/', refreshProductId },
    });

    // @ts-expect-error focused dependency shape
    const result = await new ProductResearchService().executeResearch('job-1', deps, 'lease-1');

    expect(deps.searchClient.search).toHaveBeenCalledTimes(5);
    expect(deps.llm.complete).toHaveBeenCalledTimes(1);
    const calls = deps.llm.complete.mock.calls as unknown as Array<[string, string]>;
    const prompt = JSON.parse(calls[0][1].split('\n반드시 JSON 객체 하나만 출력하십시오.')[0]);
    expect(prompt.compareFeatureSources).toBe(refreshProductId === null);
    expect(prompt.sources.map(({ url }: { url: string }) => url)).toEqual(fixture.searchResults.map(item => item.url));
    expect(deps.jobRepository.completeJob).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ result }));
    const feature = (result as unknown as ProductResearchDraftV1).features[0];
    if (refreshProductId) {
      expect(feature?.sourceComparisons).toBeUndefined();
    } else if (sourceCount === 1) {
      expect(feature?.sourceComparisons).toEqual([]);
    } else {
      expect(feature?.sourceComparisons).toEqual([
        {
          kind: 'CONFLICT',
          anchors: [
            { sourceId: 's1', excerpt: free, productScope: 'TARGET' },
            { sourceId: 's2', excerpt: paid, productScope: 'TARGET' },
          ],
        },
      ]);
    }
  });

  const failurePairs = [
    ['실패 응답', '실패 응답'],
    ['실패 응답', '예외'],
    ['예외', '실패 응답'],
    ['예외', '예외'],
  ] as const;

  function queueFailure(search: ReturnType<typeof executeDeps>['searchClient']['search'], kind: string) {
    if (kind === '예외') search.mockRejectedValueOnce(new Error('검색 연결 실패'));
    else search.mockResolvedValueOnce({ ok: false, code: 'TIMEOUT' });
  }

  it.each(failurePairs)(
    '%s→성공→%s 순서에서도 모든 질의를 마치고 근거와 부분 실패 경고를 보존한다',
    async (first, second) => {
      const fixture = stableFixture();
      const deps = executeDeps(fixture);
      const search = deps.searchClient.search;
      queueFailure(search, first);
      search.mockResolvedValueOnce({ ok: true, results: fixture.searchResults.slice(0, 1) });
      queueFailure(search, second);

      // @ts-expect-error focused dependency shape
      const result = await new ProductResearchService().executeResearch('job-1', deps, 'lease-1');

      expect(search).toHaveBeenCalledTimes(5);
      expect(deps.llm.complete).toHaveBeenCalledTimes(1);
      expect(result).toMatchObject({
        identity: { name: { value: 'Linear' } },
        sources: [
          { url: 'https://linear.app/' },
          { url: 'https://a.example/review' },
          { url: 'https://b.example/review' },
        ],
        warnings: expect.arrayContaining(['PARTIAL_SEARCH_FAILURE']),
      });
      expect(deps.jobRepository.completeJob).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({ jobId: 'job-1', leaseToken: 'lease-1', result })
      );
      expect(deps.jobRepository.retryJobLease).not.toHaveBeenCalled();
      expect(deps.jobRepository.failJob).not.toHaveBeenCalled();
    }
  );

  it.each(failurePairs)('성공 뒤 %s→%s는 연속 장애로 기존 재시도에 전달한다', async (first, second) => {
    const fixture = stableFixture();
    const deps = executeDeps(fixture);
    const search = deps.searchClient.search;
    search.mockResolvedValueOnce({ ok: true, results: fixture.searchResults });
    queueFailure(search, first);
    queueFailure(search, second);

    // @ts-expect-error focused dependency shape
    await new ProductResearchService().executeResearch('job-1', deps, 'lease-1');

    expect(search).toHaveBeenCalledTimes(3);
    expect(deps.jobRepository.retryJobLease).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ jobId: 'job-1', leaseToken: 'lease-1', errorCode: 'SEARCH_UNAVAILABLE' })
    );
    expect(deps.llm.complete).not.toHaveBeenCalled();
    expect(deps.jobRepository.completeJob).not.toHaveBeenCalled();
    expect(deps.jobRepository.failJob).not.toHaveBeenCalled();
  });

  it('빈 결과의 성공도 연속 실패를 끊으며 이전 부분 실패 경고를 지우지 않는다', async () => {
    const deps = executeDeps(stableFixture());
    queueFailure(deps.searchClient.search, '예외');
    deps.searchClient.search.mockResolvedValueOnce({ ok: true, results: [] });
    queueFailure(deps.searchClient.search, '실패 응답');

    // @ts-expect-error focused dependency shape
    const result = await new ProductResearchService().executeResearch('job-1', deps, 'lease-1');

    expect(deps.searchClient.search).toHaveBeenCalledTimes(5);
    expect(result).toMatchObject({ warnings: expect.arrayContaining(['PARTIAL_SEARCH_FAILURE']) });
    expect(deps.jobRepository.completeJob).toHaveBeenCalledTimes(1);
    expect(deps.jobRepository.retryJobLease).not.toHaveBeenCalled();
    expect(deps.jobRepository.failJob).not.toHaveBeenCalled();
  });

  it.each(['실패 응답', '예외'])(
    '검색 회복 뒤 호출자 취소 중 %s는 lease를 종료하거나 재예약하지 않는다',
    async kind => {
      const fixture = stableFixture();
      const deps = executeDeps(fixture);
      const controller = new AbortController();
      queueFailure(deps.searchClient.search, '실패 응답');
      deps.searchClient.search.mockResolvedValueOnce({ ok: true, results: fixture.searchResults });
      deps.searchClient.search.mockImplementationOnce(async () => {
        controller.abort();
        if (kind === '예외') throw new Error('취소된 검색 연결');
        return { ok: false, code: 'TIMEOUT' };
      });

      const result = await new ProductResearchService().executeResearch(
        'job-1',
        // @ts-expect-error focused dependency shape
        deps,
        'lease-1',
        { signal: controller.signal }
      );

      expect(result).toEqual({ id: 'job-1', officialUrl: 'https://linear.app/' });
      expect(deps.searchClient.search).toHaveBeenCalledTimes(3);
      expect(deps.llm.complete).not.toHaveBeenCalled();
      expect(deps.jobRepository.retryJobLease).not.toHaveBeenCalled();
      expect(deps.jobRepository.failJob).not.toHaveBeenCalled();
      expect(deps.jobRepository.completeJob).not.toHaveBeenCalled();
    }
  );

  it('단발 장애 뒤 설정 부재는 재시도 대신 즉시 설정 오류로 종료한다', async () => {
    const deps = executeDeps(stableFixture());
    queueFailure(deps.searchClient.search, '예외');
    deps.searchClient.search.mockResolvedValueOnce({ ok: false, code: 'NOT_CONFIGURED' });

    // @ts-expect-error focused dependency shape
    await new ProductResearchService().executeResearch('job-1', deps, 'lease-1');

    expect(deps.searchClient.search).toHaveBeenCalledTimes(2);
    expect(deps.jobRepository.failJob).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ jobId: 'job-1', leaseToken: 'lease-1', errorCode: 'SEARCH_NOT_CONFIGURED' })
    );
    expect(deps.jobRepository.retryJobLease).not.toHaveBeenCalled();
    expect(deps.jobRepository.completeJob).not.toHaveBeenCalled();
    expect(deps.llm.complete).not.toHaveBeenCalled();
  });

  it('fails closed when search key is missing', async () => {
    const failJob = vi.fn().mockResolvedValue(null);
    const deps = {
      jobRepository: {
        claimJob: vi.fn().mockResolvedValue({
          claimed: true,
          job: { id: 'job-1', officialUrl: 'https://linear.app/' },
        }),
        failJob,
      },
      searchClient: { search: vi.fn().mockResolvedValue({ ok: false, code: 'NOT_CONFIGURED' }) },
      llm: { getModel: vi.fn(), complete: vi.fn() },
    };
    const service = new ProductResearchService();
    // @ts-expect-error dynamic import is avoided in this isolated dependency shape
    await service.executeResearch('job-1', deps, 'lease-1');
    expect(failJob).toHaveBeenCalledWith(
      expect.objectContaining({ jobId: 'job-1', errorCode: 'SEARCH_NOT_CONFIGURED' })
    );
  });

  it('creates a stable draft from mock search and LLM fixtures with official host priority', async () => {
    const fixture = stableFixture();
    const official = fixture.sources.find(source => source.hostname === 'linear.app');
    expect(official?.relationToInput).toBe('INPUT_HOST_MATCH');
    expect(fixture.sources[0]?.relationToInput).toBe('INPUT_HOST_MATCH');
    const deps = executeDeps(fixture);
    const service = new ProductResearchService();
    // @ts-expect-error focused dependency shape
    const result = await service.executeResearch('job-1', deps, 'lease-1');
    expect(deps.jobRepository.completeJob).toHaveBeenCalledTimes(1);
    const completed = deps.jobRepository.completeJob.mock.calls[0]?.[0] as {
      result: { identity: { name: { value: string } }; warnings: string[] };
    };
    expect(completed.result.identity.name.value).toBe('Linear');
    expect(completed.result.warnings).not.toContain('PARTIAL_SEARCH_FAILURE');
    expect(result).toMatchObject({ identity: { name: { value: 'Linear' } } });
  });

  it('rejects fabricated anchors and unknown source ids', async () => {
    const forged = stableFixture({
      payload: {
        name: 'Linear',
        nameAnchors: [{ sourceId: 's1', excerpt: '없는 문장' }],
        summary: '이슈 트래킹 도구',
        summaryAnchors: [{ sourceId: 's1', excerpt: '이슈 트래킹 도구입니다' }],
        categoryCandidates: [],
        features: [],
        tags: [],
        companyCandidate: null,
        alternativeCandidates: [],
        suggestedSlug: 'linear',
        warnings: [],
      },
    });
    const forgedDeps = executeDeps(forged);
    const service = new ProductResearchService();
    // @ts-expect-error focused dependency shape
    await service.executeResearch('job-1', forgedDeps, 'lease-1');
    expect(forgedDeps.jobRepository.failJob).toHaveBeenCalledWith(
      expect.objectContaining({ jobId: 'job-1', errorCode: 'INVALID_GENERATION' })
    );

    const unknown = stableFixture({
      payload: {
        name: 'Linear',
        nameAnchors: [{ sourceId: 's9', excerpt: 'Linear는 이슈' }],
        summary: null,
        categoryCandidates: [],
        features: [],
        tags: [],
        companyCandidate: null,
        alternativeCandidates: [],
        suggestedSlug: 'linear',
        warnings: [],
      },
    });
    const unknownDeps = executeDeps(unknown);
    // @ts-expect-error focused dependency shape
    await service.executeResearch('job-1', unknownDeps, 'lease-1');
    expect(unknownDeps.jobRepository.failJob).toHaveBeenCalledWith(
      expect.objectContaining({ jobId: 'job-1', errorCode: 'INVALID_GENERATION' })
    );
  });

  it('counts external independence by hostname and applies official host evidence', async () => {
    const sameHost = stableFixture({
      searchResults: [
        { title: 'Linear 공식', url: 'https://linear.app/', description: 'Linear는 이슈 트래킹 도구입니다' },
        { title: '외부 A-1', url: 'https://a.example/one', description: '빠르게 이슈를 관리합니다' },
        { title: '외부 A-2', url: 'https://a.example/two', description: '빠르게 이슈를 관리합니다' },
      ],
      payload: {
        name: 'Linear',
        nameAnchors: [{ sourceId: 's2', excerpt: '빠르게 이슈를 관리합니다' }],
        summary: null,
        categoryCandidates: [],
        features: [],
        tags: [],
        companyCandidate: null,
        alternativeCandidates: [],
        suggestedSlug: 'linear',
        warnings: [],
      },
    });
    const draft = ProductResearchService.buildDraftValidator({
      raw: sameHost.payload,
      originalUrl: 'https://linear.app/',
      sources: sameHost.sources,
      categories: [],
      model: 'test-model',
      promptVersion: 'research-v1',
    });
    expect(draft.identity.name.evidenceType).toBe('SINGLE_EXTERNAL');

    const official = stableFixture({
      payload: {
        name: 'Linear',
        nameAnchors: [{ sourceId: 's1', excerpt: 'Linear는 이슈' }],
        summary: null,
        categoryCandidates: [],
        features: [],
        tags: [],
        companyCandidate: null,
        alternativeCandidates: [],
        suggestedSlug: 'linear',
        warnings: [],
      },
    });
    const officialDraft = ProductResearchService.buildDraftValidator({
      raw: official.payload,
      originalUrl: 'https://linear.app/',
      sources: official.sources,
      categories: [],
      model: 'test-model',
      promptVersion: 'research-v1',
    });
    expect(officialDraft.identity.name.evidenceType).toBe('INPUT_HOST');

    const documentation = ProductResearchService.buildDraftValidator({
      raw: official.payload,
      originalUrl: 'https://linear.app/',
      sources: official.sources.map(source => ({
        ...source,
        url: 'https://docs.linear.app/start',
        hostname: 'docs.linear.app',
        relationToInput: 'INPUT_HOST_MATCH' as const,
      })),
      categories: [],
      model: 'test-model',
      promptVersion: 'research-v1',
    });
    expect(documentation.identity.name.evidenceType).toBe('INPUT_HOST');
  });

  it('does not block draft creation on an empty category catalog', async () => {
    const fixture = stableFixture({
      payload: {
        name: 'Linear',
        nameAnchors: [{ sourceId: 's1', excerpt: 'Linear는 이슈' }],
        summary: null,
        categoryCandidates: [{ categoryId: 'cat-missing', reason: '후보' }],
        features: [],
        tags: [],
        companyCandidate: null,
        alternativeCandidates: [],
        suggestedSlug: 'linear',
        warnings: [],
      },
    });
    const deps = executeDeps(fixture);
    const service = new ProductResearchService();
    // @ts-expect-error focused dependency shape
    await service.executeResearch('job-1', deps, 'lease-1');
    expect(deps.jobRepository.completeJob).toHaveBeenCalledTimes(1);
  });

  it.each([400, 401])('래핑된 %s 입력 오류도 다음 attempt를 예약하지 않는다', async status => {
    const deps = executeDeps(stableFixture(), {
      complete: vi.fn().mockRejectedValue(new RetryableError('private-provider-error', status)),
    });
    // @ts-expect-error focused dependency shape
    await new ProductResearchService().executeResearch('job-1', deps, 'lease-1');
    expect(deps.jobRepository.failJob).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        jobId: 'job-1',
        leaseToken: 'lease-1',
        errorCode: status === 401 ? 'LLM_AUTHENTICATION_FAILED' : 'LLM_INVALID_REQUEST',
      })
    );
    expect(deps.jobRepository.retryJobLease).not.toHaveBeenCalled();
    expect(deps.jobRepository.completeJob).not.toHaveBeenCalled();
    expect(deps.llm.complete).toHaveBeenCalledTimes(1);
  });

  it('ends with a typed failure for structured-output refusal', async () => {
    const fixture = stableFixture();
    const deps = executeDeps(fixture, {
      complete: vi.fn().mockRejectedValue(new LlmCompletionError('LLM_RESPONSE_REFUSED')),
    });
    const service = new ProductResearchService();
    // @ts-expect-error focused dependency shape
    await service.executeResearch('job-1', deps, 'lease-1');
    expect(deps.jobRepository.failJob).toHaveBeenCalledWith(
      expect.objectContaining({ jobId: 'job-1', errorCode: 'LLM_RESPONSE_REFUSED' })
    );
  });

  it('ends with a typed failure when capability check reports unsupported', async () => {
    const fixture = stableFixture();
    const deps = executeDeps(fixture, { supportsStructuredOutput: vi.fn().mockResolvedValue(false) });
    const service = new ProductResearchService();
    // @ts-expect-error focused dependency shape
    await service.executeResearch('job-1', deps, 'lease-1');
    expect(deps.jobRepository.failJob).toHaveBeenCalledWith(
      expect.objectContaining({ jobId: 'job-1', errorCode: 'LLM_STRUCTURED_OUTPUT_UNSUPPORTED' })
    );
    expect(deps.llm.complete).not.toHaveBeenCalled();
  });

  it('질의별 rank를 round-robin으로 합친 뒤 URL 중복 제거와 최대 15개를 적용한다', async () => {
    const fixture = stableFixture({
      payload: { name: '제품', nameAnchors: [{ sourceId: 's1', excerpt: '공통 근거' }], features: [] },
    });
    const deps = executeDeps(fixture);
    let query = 0;
    deps.searchClient.search.mockImplementation(async () => {
      const index = query++;
      return {
        ok: true,
        results: Array.from({ length: 5 }, (_, rank) => ({
          title: `q${index}r${rank}`,
          url:
            rank === 1 ? 'https://duplicate.example/path#fragment' : `https://q${index}.example:8443/product/${rank}`,
          description: '공통 근거',
        })),
      };
    });
    // @ts-expect-error focused dependency shape
    await new ProductResearchService().executeResearch('job-1', deps, 'lease-1');
    const calls = deps.llm.complete.mock.calls as unknown as Array<[string, string]>;
    const input = JSON.parse(calls[0]![1].split('\n반드시')[0]!);
    expect(input.sources.map((item: { url: string }) => item.url)).toEqual([
      'https://q0.example:8443/product/0',
      'https://q1.example:8443/product/0',
      'https://q2.example:8443/product/0',
      'https://q3.example:8443/product/0',
      'https://q4.example:8443/product/0',
      'https://duplicate.example/path',
      'https://q0.example:8443/product/2',
      'https://q1.example:8443/product/2',
      'https://q2.example:8443/product/2',
      'https://q3.example:8443/product/2',
      'https://q4.example:8443/product/2',
      'https://q0.example:8443/product/3',
      'https://q1.example:8443/product/3',
      'https://q2.example:8443/product/3',
      'https://q3.example:8443/product/3',
    ]);
    expect(deps.jobRepository.completeJob).toHaveBeenCalledOnce();
  });

  it('normalizes sources before LLM synthesis', () => {
    const sources = normalizeResearchSources(
      [
        { title: 'A', url: 'https://linear.app/', description: 'plan' },
        { title: 'A dup', url: 'https://linear.app/#x', description: 'plan' },
      ],
      'linear.app'
    );
    expect(sources).toHaveLength(1);
  });
});

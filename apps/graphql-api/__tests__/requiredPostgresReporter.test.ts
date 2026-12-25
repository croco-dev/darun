import { afterEach, describe, expect, it, vi } from 'vitest';
import type { TestModule, TestState } from 'vitest/node';
import RequiredPostgresReporter from '../scripts/required-postgres-reporter';

const urls = {
  FEATURE_RELEASES_TEST_DATABASE_URL: 'postgresql://sync:sync@127.0.0.1:55437/darun_feature_releases',
  COMPANION_PRODUCTS_TEST_DATABASE_URL: 'postgresql://sync:sync@127.0.0.1:55437/darun_companion_products',
  MAGAZINE_TEST_DATABASE_URL: 'postgresql://sync:sync@127.0.0.1:55437/darun_magazine_pagination',
  WORK_EXAMPLES_TEST_DATABASE_URL: 'postgresql://sync:sync@127.0.0.1:55437/darun_work_examples',
  HOME_GOAL_RESOURCES_TEST_DATABASE_URL: 'postgresql://sync:sync@127.0.0.1:55437/darun_home_goal_resources',
  SHORTLIST_TEST_DATABASE_URL: 'postgresql://sync:sync@127.0.0.1:55437/darun_shortlists',
  SEARCH_CANDIDATES_TEST_DATABASE_URL: 'postgresql://sync:sync@127.0.0.1:55437/darun_search_candidates',
  CATEGORY_BACKFILL_TEST_DATABASE_URL: 'postgresql://sync:sync@127.0.0.1:55437/darun_category_backfill',
  FEATURE_SCREENSHOT_REFS_TEST_DATABASE_URL: 'postgresql://sync:sync@127.0.0.1:55437/darun_feature_screenshot_refs',
  FEATURE_RESEARCH_TEST_DATABASE_URL: 'postgresql://sync:sync@127.0.0.1:55437/darun_feature_research',
  LLM_SETTING_TEST_DATABASE_URL: 'postgresql://sync:sync@127.0.0.1:55437/darun_llm_settings',
  DEDUPE_TEST_DATABASE_URL: 'postgresql://sync:sync@127.0.0.1:55437/darun_tier_dedupe',
  TIER_MIGRATION_TEST_DATABASE_URL: 'postgresql://sync:sync@127.0.0.1:55437/darun_tier_migrations',
  APP_SEARCH_TEST_DATABASE_URL: 'postgresql://sync:sync@127.0.0.1:55437/darun_app_search',
  APP_SEARCH_TEST_POSTGREST_URL: 'http://127.0.0.1:3001',
  MEMO_TEST_DATABASE_URL: 'postgresql://sync:sync@127.0.0.1:55437/darun_memo_integrity',
  MEMO_TEST_POSTGREST_URL: 'http://127.0.0.1:3002',
  PROFILE_TEST_DATABASE_URL: 'postgresql://sync:sync@127.0.0.1:55437/darun_profile_integrity',
  PROFILE_TEST_POSTGREST_URL: 'http://127.0.0.1:3003',
  JOB_CONFIG_ATTEMPTS_TEST_DATABASE_URL: 'postgresql://sync:sync@127.0.0.1:55437/darun_job_config_attempts',
  TRANSLATION_TEST_DATABASE_URL: 'postgresql://sync:sync@127.0.0.1:55437/darun_translation_integrity',
  ALTERNATIVE_TEST_DATABASE_URL: 'postgresql://sync:sync@127.0.0.1:55437/darun_alternative_integrity',
  DISCONTINUATION_NOTICE_TEST_DATABASE_URL: 'postgresql://sync:sync@127.0.0.1:55437/darun_discontinuation_notices',
  PRODUCT_DETAIL_TEST_DATABASE_URL: 'postgresql://sync:sync@127.0.0.1:55437/darun_detail_freshness',
  PRODUCT_LINK_CHECKS_TEST_DATABASE_URL: 'postgresql://sync:sync@127.0.0.1:55437/darun_product_link_checks',
  PRODUCT_FILE_FORMATS_TEST_DATABASE_URL: 'postgresql://sync:sync@127.0.0.1:55437/darun_product_file_formats',
  ADMIN_JOB_HISTORY_TEST_DATABASE_URL: 'postgresql://sync:sync@127.0.0.1:55437/darun_job_history',
  COMPANY_CORRECTION_TEST_DATABASE_URL: 'postgresql://sync:sync@127.0.0.1:55437/darun_company_corrections',
  PRODUCT_CONTENT_REVIEW_TEST_DATABASE_URL: 'postgresql://sync:sync@127.0.0.1:55437/darun_product_reviews',
  PRODUCT_USAGE_CONDITIONS_TEST_DATABASE_URL: 'postgresql://sync:sync@127.0.0.1:55437/darun_product_usage_conditions',
  PRODUCT_CANDIDATES_TEST_DATABASE_URL: 'postgresql://sync:sync@127.0.0.1:55437/darun_product_candidates',
  PRODUCT_SCREENSHOT_ORDER_TEST_DATABASE_URL: 'postgresql://sync:sync@127.0.0.1:55437/darun_screenshot_order',
  ADMIN_FLOW_TEST_DATABASE_URL: 'postgresql://sync:sync@127.0.0.1:55437/darun_admin_flows',
  RELATED_FLOW_TEST_DATABASE_URL: 'postgresql://sync:sync@127.0.0.1:55437/darun_related_flows',
  ATOMIC_TEST_DATABASE_URL: 'postgresql://sync:sync@127.0.0.1:55437/darun_atomic_integrity',
  DESCRIPTION_EVIDENCE_TEST_DATABASE_URL: 'postgresql://sync:sync@127.0.0.1:55437/darun_description_integrity',
  W4_DATABASE_URL: 'postgresql://sync:sync@127.0.0.1:55437/darun_lease_integrity',
  VISUAL_SAVE_TEST_DATABASE_URL: 'postgresql://sync:sync@127.0.0.1:55437/darun_visual_save',
  VISUAL_APP_SEARCH_TEST_DATABASE_URL: 'postgresql://sync:sync@127.0.0.1:55437/darun_visual_app_search',
  SCREENSHOT_COMPARISON_TEST_DATABASE_URL: 'postgresql://sync:sync@127.0.0.1:55437/darun_screenshot_comparison',
  VISUAL_GUIDES_TEST_DATABASE_URL: 'postgresql://sync:sync@127.0.0.1:55437/darun_visual_guides',
  ADMIN_LIST_SEARCH_TEST_DATABASE_URL: 'postgresql://sync:sync@127.0.0.1:55437/darun_admin_list_search',
  FLOW_DETAIL_TEST_DATABASE_URL: 'postgresql://sync:sync@127.0.0.1:55437/darun_flow_detail',
  MIGRATION_BASELINE_TEST_DATABASE_URL: 'postgresql://sync:sync@127.0.0.1:55437/darun_migration_baseline',
  RECOVERY_TEST_DATABASE_URL: 'postgresql://sync:sync@127.0.0.1:55437/darun_recovery',
};
const groups = {
  'feature-releases': ['__tests__/featureReleases.pg.test.ts'],
  companions: ['__tests__/companionProducts.pg.test.ts'],
  'link-checks': ['__tests__/adminProductLinkChecks.pg.test.ts'],
  'file-formats': ['__tests__/productFileFormats.pg.test.ts'],
  magazines: ['__tests__/magazinePagination.pg.test.ts'],
  'work-examples': ['__tests__/workExamples.pg.test.ts'],
  'home-goal-resources': ['__tests__/homeGoalResources.pg.test.ts'],
  shortlists: ['__tests__/shortlists.pg.test.ts'],
  'search-candidates': ['__tests__/searchCandidates.pg.test.ts'],
  'category-backfill': ['__tests__/seedCategories.pg.test.ts'],
  'feature-screenshots': ['__tests__/featureScreenshotReferences.pg.test.ts'],
  'feature-research': ['__tests__/productFeatureResearch.pg.test.ts'],
  llm: ['__tests__/llmSettingConcurrency.pg.test.ts'],
  graphql: [
    '__tests__/jobConfigAttempts.pg.test.ts',
    '__tests__/translationIntegrity.pg.test.ts',
    '__tests__/alternativeReplacement.pg.test.ts',
    '__tests__/productDiscontinuationNotice.pg.test.ts',
    '__tests__/productDetailFreshness.pg.test.ts',
    '__tests__/adminJobHistory.pg.test.ts',
    '__tests__/adminCompanyCorrections.pg.test.ts',
    '__tests__/adminProductContentReview.pg.test.ts',
    '__tests__/adminProductUsageConditions.pg.test.ts',
    '__tests__/existingProductCandidates.pg.test.ts',
    '__tests__/productScreenshotOrder.pg.test.ts',
    '__tests__/adminProductFlowPagination.pg.test.ts',
    '__tests__/screenshotFlowPagination.pg.test.ts',
    '__tests__/screenshotComparisons.pg.test.ts',
    '__tests__/visualGuides.pg.test.ts',
    '__tests__/adminListSearch.pg.test.ts',
  ],
  products: [
    'src/__tests__/W3AtomicApplyMaterialize.pg.test.ts',
    'src/__tests__/descriptionEvidence.postgresql.test.ts',
    'src/__tests__/W4JobLeaseRecovery.pg.test.ts',
    'src/__tests__/ProductFlowDetail.pg.test.ts',
    'src/__tests__/VisualSave.pg.test.ts',
    'src/__tests__/VisualAppSearch.pg.test.ts',
  ],
  baseline: ['__tests__/migrationBaseline.pg.test.ts'],
  tier: ['src/remove-duplicates.pg.test.ts'],
  'tier-migrations': ['src/migrate.pg.test.ts'],
  'tier-postgrest': [
    'src/app/apps/app-search.pg.test.ts',
    'src/app/admin/app-memo.pg.test.ts',
    'src/utils/ensure-user-profile.pg.test.ts',
  ],
  recovery: ['__tests__/jobRecoveryTick.pg.test.ts'],
};
type Group = keyof typeof groups;

function configureGroup(group: Group) {
  for (const [name, value] of Object.entries(urls)) vi.stubEnv(name, value);
  vi.stubEnv('REQUIRED_POSTGRES_GROUP', group);
  vi.stubEnv('W4_PG', '1');
}

function fixtureModule(file: string, states: readonly TestState[], state: ReturnType<TestModule['state']>): TestModule {
  // Model only the public Vitest result methods consumed by the reporter.
  return {
    moduleId: `/fixture/${file}`,
    state: () => state,
    children: {
      allTests: () => states.map(state => ({ result: () => ({ state }) }))[Symbol.iterator](),
    },
  } as unknown as TestModule;
}

function completeModules(group: Group, omit: readonly string[] = []): TestModule[] {
  return groups[group].filter(file => !omit.includes(file)).map(file => fixtureModule(file, ['passed'], 'passed'));
}

describe('required PostgreSQL CI reporter rules', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it.each([
    ['companions', 'COMPANION_PRODUCTS_TEST_DATABASE_URL'],
    ['link-checks', 'PRODUCT_LINK_CHECKS_TEST_DATABASE_URL'],
    ['llm', 'LLM_SETTING_TEST_DATABASE_URL'],
    ['feature-research', 'FEATURE_RESEARCH_TEST_DATABASE_URL'],
    ['feature-releases', 'FEATURE_RELEASES_TEST_DATABASE_URL'],
    ['magazines', 'MAGAZINE_TEST_DATABASE_URL'],
    ['work-examples', 'WORK_EXAMPLES_TEST_DATABASE_URL'],
    ['home-goal-resources', 'HOME_GOAL_RESOURCES_TEST_DATABASE_URL'],
    ['shortlists', 'SHORTLIST_TEST_DATABASE_URL'],
    ['search-candidates', 'SEARCH_CANDIDATES_TEST_DATABASE_URL'],
    ['category-backfill', 'CATEGORY_BACKFILL_TEST_DATABASE_URL'],
    ['graphql', 'JOB_CONFIG_ATTEMPTS_TEST_DATABASE_URL'],
    ['graphql', 'TRANSLATION_TEST_DATABASE_URL'],
    ['graphql', 'ALTERNATIVE_TEST_DATABASE_URL'],
    ['graphql', 'DISCONTINUATION_NOTICE_TEST_DATABASE_URL'],
    ['graphql', 'PRODUCT_DETAIL_TEST_DATABASE_URL'],
    ['graphql', 'RELATED_FLOW_TEST_DATABASE_URL'],
    ['graphql', 'PRODUCT_CONTENT_REVIEW_TEST_DATABASE_URL'],
    ['graphql', 'PRODUCT_USAGE_CONDITIONS_TEST_DATABASE_URL'],
    ['graphql', 'PRODUCT_CANDIDATES_TEST_DATABASE_URL'],
    ['graphql', 'PRODUCT_SCREENSHOT_ORDER_TEST_DATABASE_URL'],
    ['graphql', 'SCREENSHOT_COMPARISON_TEST_DATABASE_URL'],
    ['graphql', 'VISUAL_GUIDES_TEST_DATABASE_URL'],
    ['graphql', 'ADMIN_LIST_SEARCH_TEST_DATABASE_URL'],
    ['products', 'ATOMIC_TEST_DATABASE_URL'],
    ['products', 'DESCRIPTION_EVIDENCE_TEST_DATABASE_URL'],
    ['products', 'W4_DATABASE_URL'],
    ['products', 'FLOW_DETAIL_TEST_DATABASE_URL'],
    ['products', 'VISUAL_SAVE_TEST_DATABASE_URL'],
    ['products', 'VISUAL_APP_SEARCH_TEST_DATABASE_URL'],
    ['baseline', 'MIGRATION_BASELINE_TEST_DATABASE_URL'],
    ['tier', 'DEDUPE_TEST_DATABASE_URL'],
    ['tier-migrations', 'TIER_MIGRATION_TEST_DATABASE_URL'],
    ['tier-postgrest', 'APP_SEARCH_TEST_DATABASE_URL'],
    ['tier-postgrest', 'APP_SEARCH_TEST_POSTGREST_URL'],
    ['tier-postgrest', 'MEMO_TEST_DATABASE_URL'],
    ['tier-postgrest', 'MEMO_TEST_POSTGREST_URL'],
    ['tier-postgrest', 'PROFILE_TEST_DATABASE_URL'],
    ['tier-postgrest', 'PROFILE_TEST_POSTGREST_URL'],
    ['recovery', 'RECOVERY_TEST_DATABASE_URL'],
  ] as const)('fails before running when %s lacks %s', (group, name) => {
    configureGroup(group);
    vi.stubEnv(name, undefined);
    expect(() => new RequiredPostgresReporter().onInit()).toThrow(`Required PostgreSQL test URL is missing: ${name}`);
  });

  it('requires an explicit suite group', () => {
    configureGroup('graphql');
    vi.stubEnv('REQUIRED_POSTGRES_GROUP', undefined);
    expect(() => new RequiredPostgresReporter().onInit()).toThrow(
      'Required PostgreSQL suite group is missing or unknown'
    );
  });

  it('requires the lease opt-in', () => {
    configureGroup('products');
    vi.stubEnv('W4_PG', undefined);
    expect(() => new RequiredPostgresReporter().onInit()).toThrow('Required PostgreSQL lease tests need W4_PG=1');
  });

  it.each(Object.keys(groups) as Group[])('succeeds and reports every collected suite in %s', group => {
    configureGroup(group);
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    const reporter = new RequiredPostgresReporter();
    reporter.onInit();
    reporter.onTestRunEnd(completeModules(group));
    for (const file of groups[group]) {
      expect(log).toHaveBeenCalledWith(`[PostgreSQL integrity] /fixture/${file}: 1/1 passed, 0 skipped`);
    }
  });

  it.each([
    ['companions', '__tests__/companionProducts.pg.test.ts'],
    ['tier', 'src/remove-duplicates.pg.test.ts'],
    ['tier-postgrest', 'src/app/admin/app-memo.pg.test.ts'],
    ['magazines', '__tests__/magazinePagination.pg.test.ts'],
    ['category-backfill', '__tests__/seedCategories.pg.test.ts'],
    ['graphql', '__tests__/alternativeReplacement.pg.test.ts'],
    ['graphql', '__tests__/productDiscontinuationNotice.pg.test.ts'],
    ['graphql', '__tests__/productDetailFreshness.pg.test.ts'],
    ['graphql', '__tests__/adminProductContentReview.pg.test.ts'],
    ['graphql', '__tests__/adminProductUsageConditions.pg.test.ts'],
    ['graphql', '__tests__/existingProductCandidates.pg.test.ts'],
    ['graphql', '__tests__/productScreenshotOrder.pg.test.ts'],
    ['graphql', '__tests__/screenshotComparisons.pg.test.ts'],
    ['graphql', '__tests__/adminListSearch.pg.test.ts'],
    ['products', 'src/__tests__/descriptionEvidence.postgresql.test.ts'],
    ['products', 'src/__tests__/W4JobLeaseRecovery.pg.test.ts'],
    ['products', 'src/__tests__/ProductFlowDetail.pg.test.ts'],
    ['products', 'src/__tests__/VisualSave.pg.test.ts'],
    ['products', 'src/__tests__/VisualAppSearch.pg.test.ts'],
  ] as const)('fails when %s omits %s even though its other suites pass', (group, file) => {
    configureGroup(group);
    const reporter = new RequiredPostgresReporter();
    reporter.onInit();
    expect(() => reporter.onTestRunEnd(completeModules(group, [file]))).toThrow(
      `Required PostgreSQL suite was not collected: ${file}`
    );
  });

  it('fails when no required suites are collected', () => {
    configureGroup('products');
    const reporter = new RequiredPostgresReporter();
    reporter.onInit();
    expect(() => reporter.onTestRunEnd([])).toThrow('Required PostgreSQL suite was not collected');
  });

  describe.each([
    ['companions', '__tests__/companionProducts.pg.test.ts'],
    ['tier', 'src/remove-duplicates.pg.test.ts'],
    ['tier-postgrest', 'src/utils/ensure-user-profile.pg.test.ts'],
    ['magazines', '__tests__/magazinePagination.pg.test.ts'],
    ['graphql', '__tests__/alternativeReplacement.pg.test.ts'],
    ['graphql', '__tests__/productDiscontinuationNotice.pg.test.ts'],
    ['graphql', '__tests__/productDetailFreshness.pg.test.ts'],
    ['products', 'src/__tests__/descriptionEvidence.postgresql.test.ts'],
    ['products', 'src/__tests__/W4JobLeaseRecovery.pg.test.ts'],
  ] as const)('%s required suite %s', (group, file) => {
    it.each([
      { label: 'all skipped', states: ['skipped'], moduleState: 'skipped' },
      { label: 'partially skipped', states: ['passed', 'skipped'], moduleState: 'passed' },
      { label: 'todo', states: ['skipped'], moduleState: 'skipped' },
      { label: 'no tests', states: [], moduleState: 'passed' },
      { label: 'regression assertion', states: ['failed'], moduleState: 'failed' },
    ] as const)('rejects $label', ({ states, moduleState }) => {
      configureGroup(group);
      vi.spyOn(console, 'log').mockImplementation(() => {});
      const reporter = new RequiredPostgresReporter();
      reporter.onInit();
      const modules = completeModules(group, [file]);
      modules.push(fixtureModule(file, states, moduleState));
      expect(() => reporter.onTestRunEnd(modules)).toThrow(
        `Required PostgreSQL tests must all run and pass: /fixture/${file}`
      );
    });
  });
});

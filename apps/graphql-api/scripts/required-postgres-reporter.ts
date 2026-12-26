import type { Reporter, TestModule } from 'vitest/node';

const groups = {
  companions: {
    '__tests__/companionProducts.pg.test.ts': 'COMPANION_PRODUCTS_TEST_DATABASE_URL',
  },
  magazines: {
    '__tests__/magazinePagination.pg.test.ts': 'MAGAZINE_TEST_DATABASE_URL',
  },
  'work-examples': {
    '__tests__/workExamples.pg.test.ts': 'WORK_EXAMPLES_TEST_DATABASE_URL',
  },
  shortlists: {
    '__tests__/shortlists.pg.test.ts': 'SHORTLIST_TEST_DATABASE_URL',
  },
  'search-candidates': {
    '__tests__/searchCandidates.pg.test.ts': 'SEARCH_CANDIDATES_TEST_DATABASE_URL',
  },
  'home-goal-resources': {
    '__tests__/homeGoalResources.pg.test.ts': 'HOME_GOAL_RESOURCES_TEST_DATABASE_URL',
  },
  'category-backfill': {
    '__tests__/seedCategories.pg.test.ts': 'CATEGORY_BACKFILL_TEST_DATABASE_URL',
  },
  'feature-releases': {
    '__tests__/featureReleases.pg.test.ts': 'FEATURE_RELEASES_TEST_DATABASE_URL',
  },
  'feature-comparison': {
    '__tests__/productFeatureComparison.pg.test.ts': 'FEATURE_COMPARISON_TEST_DATABASE_URL',
  },
  'file-formats': {
    '__tests__/productFileFormats.pg.test.ts': 'PRODUCT_FILE_FORMATS_TEST_DATABASE_URL',
  },
  'link-checks': {
    '__tests__/adminProductLinkChecks.pg.test.ts': 'PRODUCT_LINK_CHECKS_TEST_DATABASE_URL',
  },
  'feature-screenshots': {
    '__tests__/featureScreenshotReferences.pg.test.ts': 'FEATURE_SCREENSHOT_REFS_TEST_DATABASE_URL',
  },
  'feature-research': {
    '__tests__/productFeatureResearch.pg.test.ts': 'FEATURE_RESEARCH_TEST_DATABASE_URL',
  },
  llm: {
    '__tests__/llmSettingConcurrency.pg.test.ts': 'LLM_SETTING_TEST_DATABASE_URL',
  },
  tier: {
    'src/remove-duplicates.pg.test.ts': 'DEDUPE_TEST_DATABASE_URL',
  },
  'tier-migrations': {
    'src/migrate.pg.test.ts': 'TIER_MIGRATION_TEST_DATABASE_URL',
  },
  'tier-postgrest': {
    'src/app/apps/app-search.pg.test.ts': ['APP_SEARCH_TEST_DATABASE_URL', 'APP_SEARCH_TEST_POSTGREST_URL'],
    'src/app/admin/app-memo.pg.test.ts': ['MEMO_TEST_DATABASE_URL', 'MEMO_TEST_POSTGREST_URL'],
    'src/utils/ensure-user-profile.pg.test.ts': ['PROFILE_TEST_DATABASE_URL', 'PROFILE_TEST_POSTGREST_URL'],
  },
  graphql: {
    '__tests__/jobConfigAttempts.pg.test.ts': 'JOB_CONFIG_ATTEMPTS_TEST_DATABASE_URL',
    '__tests__/translationIntegrity.pg.test.ts': 'TRANSLATION_TEST_DATABASE_URL',
    '__tests__/alternativeReplacement.pg.test.ts': 'ALTERNATIVE_TEST_DATABASE_URL',
    '__tests__/productDiscontinuationNotice.pg.test.ts': 'DISCONTINUATION_NOTICE_TEST_DATABASE_URL',
    '__tests__/productDetailFreshness.pg.test.ts': 'PRODUCT_DETAIL_TEST_DATABASE_URL',
    '__tests__/adminJobHistory.pg.test.ts': 'ADMIN_JOB_HISTORY_TEST_DATABASE_URL',
    '__tests__/adminCompanyCorrections.pg.test.ts': 'COMPANY_CORRECTION_TEST_DATABASE_URL',
    '__tests__/adminProductContentReview.pg.test.ts': 'PRODUCT_CONTENT_REVIEW_TEST_DATABASE_URL',
    '__tests__/adminProductUsageConditions.pg.test.ts': 'PRODUCT_USAGE_CONDITIONS_TEST_DATABASE_URL',
    '__tests__/existingProductCandidates.pg.test.ts': 'PRODUCT_CANDIDATES_TEST_DATABASE_URL',
    '__tests__/productScreenshotOrder.pg.test.ts': 'PRODUCT_SCREENSHOT_ORDER_TEST_DATABASE_URL',
    '__tests__/adminProductFlowPagination.pg.test.ts': 'ADMIN_FLOW_TEST_DATABASE_URL',
    '__tests__/screenshotFlowPagination.pg.test.ts': 'RELATED_FLOW_TEST_DATABASE_URL',
    '__tests__/screenshotComparisons.pg.test.ts': 'SCREENSHOT_COMPARISON_TEST_DATABASE_URL',
    '__tests__/visualGuides.pg.test.ts': 'VISUAL_GUIDES_TEST_DATABASE_URL',
    '__tests__/adminListSearch.pg.test.ts': 'ADMIN_LIST_SEARCH_TEST_DATABASE_URL',
  },
  products: {
    'src/__tests__/W3AtomicApplyMaterialize.pg.test.ts': 'ATOMIC_TEST_DATABASE_URL',
    'src/__tests__/descriptionEvidence.postgresql.test.ts': 'DESCRIPTION_EVIDENCE_TEST_DATABASE_URL',
    'src/__tests__/W4JobLeaseRecovery.pg.test.ts': 'W4_DATABASE_URL',
    'src/__tests__/VisualSave.pg.test.ts': 'VISUAL_SAVE_TEST_DATABASE_URL',
    'src/__tests__/VisualAppSearch.pg.test.ts': 'VISUAL_APP_SEARCH_TEST_DATABASE_URL',
    'src/__tests__/ProductFlowDetail.pg.test.ts': 'FLOW_DETAIL_TEST_DATABASE_URL',
  },
  baseline: {
    '__tests__/migrationBaseline.pg.test.ts': 'MIGRATION_BASELINE_TEST_DATABASE_URL',
  },
  recovery: {
    '__tests__/jobRecoveryTick.pg.test.ts': 'RECOVERY_TEST_DATABASE_URL',
  },
};

// Used only by the dedicated CI commands; ordinary local tests remain optional.
export default class RequiredPostgresReporter implements Reporter {
  private expected: string[] = [];

  onInit() {
    const group = process.env['REQUIRED_POSTGRES_GROUP'];
    if (!group || !Object.prototype.hasOwnProperty.call(groups, group)) {
      throw new Error('Required PostgreSQL suite group is missing or unknown');
    }
    const suites = groups[group as keyof typeof groups];
    this.expected = Object.keys(suites);
    for (const name of Object.values(suites).flat()) {
      if (!process.env[name]?.trim()) throw new Error(`Required PostgreSQL test URL is missing: ${name}`);
    }
    if (group === 'products' && process.env['W4_PG'] !== '1') {
      throw new Error('Required PostgreSQL lease tests need W4_PG=1');
    }
  }

  onTestRunEnd(modules: ReadonlyArray<TestModule>) {
    for (const file of this.expected) {
      if (!modules.some(module => module.moduleId.replace(/\\/g, '/').endsWith(`/${file}`))) {
        throw new Error(`Required PostgreSQL suite was not collected: ${file}`);
      }
    }
    for (const module of modules) {
      const tests = [...module.children.allTests()];
      const passed = tests.filter(test => test.result().state === 'passed').length;
      const skipped = tests.filter(test => test.result().state === 'skipped').length;
      console.log(`[PostgreSQL integrity] ${module.moduleId}: ${passed}/${tests.length} passed, ${skipped} skipped`);
      if (module.state() !== 'passed' || tests.length === 0 || passed !== tests.length) {
        throw new Error(`Required PostgreSQL tests must all run and pass: ${module.moduleId}`);
      }
    }
  }
}

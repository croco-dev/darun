import { defineConfig } from '@playwright/test';
import touchConfig from './playwright.touch.config';

export default defineConfig({
  ...touchConfig,
  testMatch: [
    'home-product-count.spec.ts',
    'category-discovery.spec.ts',
    'resume-discovery.spec.ts',
    'action-discovery.spec.ts',
    'feature-discovery.spec.ts',
    'file-format-discovery.spec.ts',
    'search-match-view.spec.ts',
    'work-examples.spec.ts',
    'home-goals.spec.ts',
  ],
  outputDir: process.env.HOME_EVIDENCE_DIR ?? './test-results/home-product-count',
});

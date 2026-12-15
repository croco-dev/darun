import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

// Screens built outside the shared system pick colors by role and reuse the shared parts.
const MIGRATED = [
  'app/comparisons/page.tsx',
  'app/comparisons/[id]/page.tsx',
  'app/comparisons/error.tsx',
  'app/flows/compare/page.tsx',
  'app/guides/[slug]/page.tsx',
  'features/flows/FlowComparison.tsx',
  'features/flows/FlowComparisonPanel.tsx',
  'features/flows/FlowEmbedShare.tsx',
  'features/screenshots/ScreenshotComparisons.tsx',
  'features/screenshots/ScreenshotPatternExamples.tsx',
  'features/screenshots/ScreenshotResultNavigation.tsx',
  'features/screenshots/ScreenshotDetail.tsx',
  'features/apps/AppDetail.tsx',
  'features/apps/AppCardGrid.tsx',
];

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

describe('shared styling', () => {
  it.each(MIGRATED)('%s uses color roles instead of palette steps', path => {
    expect(read(path)).not.toMatch(
      /(?:text|bg|border|divide|ring|decoration)-(?:dark|surface)-\d+|bg-white|ring-black/
    );
  });

  it('shows guide screens in the shared screenshot frame', () => {
    expect(read('app/guides/[slug]/page.tsx')).not.toMatch(/<img\b/);
  });
});

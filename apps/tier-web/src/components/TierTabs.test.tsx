// @vitest-environment jsdom
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { getVisibleTiers, TierTabs } from './TierTabs';

vi.mock('next/link', async importOriginal => ({
  ...(await importOriginal<typeof import('next/link')>()),
  useLinkStatus: () => ({ pending: false }),
}));

describe('ranking tabs', () => {
  it('offers only reviewed tiers with their counts and never a tab for apps waiting for review', () => {
    const markup = renderToStaticMarkup(<TierTabs currentTier={1} counts={{ 1: 22, 2: 5, 3: 1, 0: 4 }} />);
    const container = document.createElement('div');
    container.innerHTML = markup;
    expect([...container.querySelectorAll('a')].map(link => [link.getAttribute('href'), link.textContent])).toEqual([
      ['/?tier=1', '1티어 22'],
      ['/?tier=2', '2티어 5'],
      ['/?tier=3', '3티어 1'],
      ['/?tier=0', '티어 없음 4'],
    ]);
    expect(markup).not.toContain('검토 전');
  });

  it('hides empty tabs but keeps the tab being viewed', () => {
    expect(getVisibleTiers(1, { 1: 3, 2: 0, 3: 2, 0: 0 })).toEqual([1, 3]);
    expect(getVisibleTiers(0, { 1: 3, 2: 0, 3: 2, 0: 0 })).toEqual([1, 3, 0]);
  });

  it('keeps the numbered tiers without counts when the counts cannot be read', () => {
    expect(getVisibleTiers(2, null)).toEqual([1, 2, 3]);
    expect(getVisibleTiers(0, null)).toEqual([1, 2, 3, 0]);
  });
});

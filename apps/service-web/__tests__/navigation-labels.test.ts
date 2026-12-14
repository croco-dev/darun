import { createTranslator } from 'use-intl/core';
import { describe, expect, it } from 'vitest';
import en from '../messages/en.json';
import ko from '../messages/ko.json';

const locales = [
  ['ko', ko],
  ['en', en],
] as const;

describe.each(locales)('%s navigation labels', (_locale, messages) => {
  it('calls the browse screen by one name from the menu, its heading and every empty state that leads there', () => {
    const screen = messages.Search.page.title;

    expect(screen.toLowerCase()).toContain(messages.Layout.header.browse.toLowerCase());
    expect(messages.Alternative.empty.button).toBe(screen);
    expect(messages.Ranking.empty.button).toBe(screen);
    expect(messages.category.browseAll).toBe(screen);
  });

  it('calls the ranking by one name in the menu, its heading, its breadcrumb and the home section', () => {
    const ranking = messages.Layout.header.ranking;

    expect([messages.Ranking.section.title, messages.Ranking.breadcrumb, messages.home.trending.title]).toEqual([
      ranking,
      ranking,
      ranking,
    ]);
    expect(
      new Set([
        messages.FeatureDiscovery.browseRanking,
        messages.ActionDiscovery.browseRanking,
        messages.recentArchive.browseRanking,
        messages.Magazine.index.ranking,
        messages.NotFound.ranking,
        messages.Ranking.recent.back,
      ]).size
    ).toBe(1);
  });

  it('uses one label for moving to a full list and another for loading more in place', () => {
    const moves = [messages.home.recent.more, messages.home.category.more, messages.home.trending.more];
    const loads = [
      messages.FeatureDiscovery.loadMore,
      messages.recentArchive.loadMore,
      messages.Magazine.relatedToProduct.more,
      messages.category.loadMore,
    ];

    expect(new Set([...moves, messages.home.magazine.more]).size).toBe(1);
    for (const load of loads) expect(moves).not.toContain(load);
  });
});

describe('Korean recommendation wording', () => {
  it('keeps 추천 for upvotes only and never calls an upvote 투표', () => {
    expect(JSON.stringify(ko)).not.toContain('투표');
    expect(ko.Alternative.list.reason).not.toContain('추천');
  });
});

describe('interpolated labels', () => {
  it.each([
    ['ko', ko, '서비스 1,234개', '추천 1,234', '피그마 (새 창에서 열림)'],
    ['en', en, '1,234 services', '1,234 upvotes', 'Figma (opens in a new tab)'],
  ] as const)('%s fills counts and link names', (locale, messages, count, votes, external) => {
    const t = createTranslator({ locale, messages });

    expect(t('category.count', { count: 1234 })).toBe(count);
    expect(t('ProductDetail.voteCount.label', { count: 1234 })).toBe(votes);
    expect(t('Common.opensInNewTab', { label: locale === 'ko' ? '피그마' : 'Figma' })).toBe(external);
    expect(t('ResumeDiscovery.history.removeLabel', { name: 'Figma' })).toContain('Figma');
    expect(t('ProductDetail.compareTray.remove', { name: 'Figma' })).toContain('Figma');
    expect(t('ProductDetail.compareButton.addNamed', { name: 'Figma' })).toContain(
      t('ProductDetail.compareButton.add')
    );
  });
});

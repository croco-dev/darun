import { createTranslator } from 'use-intl/core';
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import enMessages from '../messages/en.json';
import koMessages from '../messages/ko.json';

describe('messages i18n formatting', () => {
  it('names the magazine after the brand in both languages', () => {
    const badge = 'info.badge';
    expect(createTranslator({ locale: 'en', messages: enMessages, namespace: 'Magazine' })(badge)).toBe(
      'Darun Magazine'
    );
    expect(createTranslator({ locale: 'ko', messages: koMessages, namespace: 'Magazine' })(badge)).toBe('다른 매거진');
  });

  it('en search resultTitle interpolates query parameter correctly', () => {
    const t = createTranslator({ locale: 'en', messages: enMessages });
    const formatted = t('Search.page.resultTitle', { query: 'test-query' });
    expect(formatted).toContain('test-query');
    expect(formatted).not.toContain('{query}');
  });

  it('ko search resultTitle interpolates query parameter correctly', () => {
    const t = createTranslator({ locale: 'ko', messages: koMessages });
    const formatted = t('Search.page.resultTitle', { query: 'test-query' });
    expect(formatted).toContain('test-query');
    expect(formatted).not.toContain('{query}');
  });

  it('en search empty noResults interpolates query parameter correctly', () => {
    const t = createTranslator({ locale: 'en', messages: enMessages });
    const formatted = t('Search.list.empty.noResults', { query: 'test-query' });
    expect(formatted).toContain('test-query');
    expect(formatted).not.toContain('{query}');
  });

  it('ko search empty noResults interpolates query parameter correctly', () => {
    const t = createTranslator({ locale: 'ko', messages: koMessages });
    const formatted = t('Search.list.empty.noResults', { query: 'test-query' });
    expect(formatted).toContain('test-query');
    expect(formatted).not.toContain('{query}');
  });

  it('en Compare title interpolates name1 and name2 correctly', () => {
    const t = createTranslator({ locale: 'en', messages: enMessages });
    const formatted = t('Compare.title', { name1: 'Figma', name2: 'Sketch' });
    expect(formatted).toBe('Figma vs Sketch Comparison');
  });

  it('ko Compare title interpolates name1 and name2 correctly', () => {
    const t = createTranslator({ locale: 'ko', messages: koMessages });
    const formatted = t('Compare.title', { name1: '피그마', name2: '스케치' });
    expect(formatted).toBe('피그마 vs 스케치 비교');
  });

  it('Layout.footer.disclaimer does not contain raw html tags in en or ko', () => {
    const tEn = createTranslator({ locale: 'en', messages: enMessages });
    const tKo = createTranslator({ locale: 'ko', messages: koMessages });
    expect(tEn('Layout.footer.disclaimer')).not.toContain('<br');
    expect(tKo('Layout.footer.disclaimer')).not.toContain('<br');
  });

  it.each([
    ['ko', koMessages, '피그마 공식 사이트 (새 창에서 열림)', '피그마 대신 비교할 서비스'],
    ['en', enMessages, 'Figma official site (opens in a new tab)', 'Services to compare instead of Figma'],
  ] as const)('%s comparison column labels interpolate the service name', (locale, messages, official, switchList) => {
    const t = createTranslator({ locale, messages });
    const name = locale === 'ko' ? '피그마' : 'Figma';
    expect(t('Compare.column.officialLabel', { name })).toBe(official);
    expect(t('Compare.column.switchList', { name })).toBe(switchList);
  });

  it.each([
    ['ko', koMessages],
    ['en', enMessages],
  ] as const)('%s compare-with label keeps the visible text and names the alternative', (locale, messages) => {
    const t = createTranslator({ locale, messages });
    const label = t('ProductDetail.compareButton.compareWithLabel', { name: 'Sketch' });
    // The accessible name starts with the visible button text so voice control can target it.
    expect(label.startsWith(t('ProductDetail.compareButton.compareWith'))).toBe(true);
    expect(label).toContain('Sketch');
    expect(label).not.toContain('{name}');
  });

  it.each([
    ['ko', koMessages, '서비스 1개를 표시합니다', '서비스 20개를 표시합니다'],
    ['en', enMessages, 'Showing 1 service', 'Showing 20 services'],
  ] as const)('%s search count speaks of the services on screen, not of every match', (locale, messages, one, many) => {
    const t = createTranslator({ locale, messages });
    expect(t('Search.list.resultCount', { count: 1 })).toBe(one);
    expect(t('Search.list.resultCount', { count: 20 })).toBe(many);
  });

  it('calls the votes visitors give upvotes everywhere on the English site', () => {
    const t = createTranslator({ locale: 'en', messages: enMessages });
    const copy = [
      t('Ranking.recent.title'),
      t('Ranking.recent.description'),
      t('Ranking.recent.votes', { count: 2 }),
      t('Ranking.recent.empty'),
      t('About.sections.architecture.description'),
      t('About.sections.neutrality.description'),
    ];
    for (const text of copy) {
      expect(text).toMatch(/upvote/i);
      expect(text).not.toMatch(/recommend/i);
    }
  });

  it.each([
    ['ko', koMessages, '확인하지 못했습니다', /찾지 못했|없습니다|등록되지/],
    ['en', enMessages, 'couldn’t check', /not found|no service|listed/i],
  ] as const)(
    '%s official address failure says the check failed, not that nothing is listed',
    (locale, messages, failed, missing) => {
      const text = createTranslator({ locale, messages })('Search.official.error');
      expect(text).toContain(failed);
      expect(text).not.toMatch(missing);
    }
  );

  it('ko and en define the same message keys', () => {
    const keys = (value: unknown, prefix = ''): string[] =>
      typeof value === 'object' && value !== null && !Array.isArray(value)
        ? Object.entries(value).flatMap(([key, child]) => keys(child, `${prefix}${key}.`))
        : [prefix.slice(0, -1)];
    expect(keys(koMessages).sort()).toEqual(keys(enMessages).sort());
  });
});

describe('messages the search result list reads', () => {
  // The service result list reads every Search.list key it uses at render time; a missing one shows the raw key.
  const source = readFileSync(
    join(__dirname, '../../../libs/search/shell/src/components/SearchProductList/SearchProductList.tsx'),
    'utf8'
  );
  const keys = [...new Set([...source.matchAll(/t\('(list\.[A-Za-z.]+)'/g)].map(match => `Search.${match[1]}`))];

  it.each([
    ['ko', koMessages],
    ['en', enMessages],
  ] as const)('defines every key in %s', (_locale, messages) => {
    expect(keys.length).toBeGreaterThan(0);
    const missing = keys.filter(
      key =>
        key
          .split('.')
          .reduce<unknown>(
            (node, part) => (node && typeof node === 'object' ? (node as Record<string, unknown>)[part] : undefined),
            messages
          ) === undefined
    );
    expect(missing).toEqual([]);
  });
});

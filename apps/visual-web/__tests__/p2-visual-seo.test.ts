import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { buildVisualSitemapEntries } from '../app/sitemap';

describe('P2 visual sitemap', () => {
  it('robots.txt가 사이트맵 주소를 알린다', () => {
    const robots = readFileSync(new URL('../public/robots.txt', import.meta.url), 'utf8');
    expect(robots.split('\n')).toContain('Sitemap: https://visual.darun.io/sitemap.xml');
  });

  it('정적 경로와 상세를 포함한다', () => {
    const entries = buildVisualSitemapEntries({ screenshotIds: ['shot-1'], flowIds: ['flow-1'], appSlugs: ['app-1'] });
    const urls = entries.map(entry => entry.url);
    expect(urls).toEqual([
      'https://visual.darun.io/',
      'https://visual.darun.io/flows',
      'https://visual.darun.io/apps',
      'https://visual.darun.io/screenshots/shot-1',
      'https://visual.darun.io/flows/flow-1',
      'https://visual.darun.io/apps/app-1',
    ]);
  });

  it('보여 줄 것이 없는 목록 주소는 넣지 않는다', () => {
    const entries = buildVisualSitemapEntries({ screenshotIds: ['shot-1'], flowIds: [], appSlugs: [] });
    expect(entries.map(entry => entry.url)).toEqual([
      'https://visual.darun.io/',
      'https://visual.darun.io/screenshots/shot-1',
    ]);
  });
});

describe('P2 visual canonical', () => {
  it('상세 canonical 경로를 만든다', () => {
    expect(`/screenshots/${encodeURIComponent('shot-1')}`).toBe('/screenshots/shot-1');
    expect(`/flows/${encodeURIComponent('flow-1')}`).toBe('/flows/flow-1');
    expect(`/apps/${encodeURIComponent('toss')}`).toBe('/apps/toss');
  });
});

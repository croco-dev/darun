'use client';
import { Bookmark, Button, focusRingClassName, X } from '@darun/ui';
import { Link } from '@darun/utils-router';
import { createContext, type ReactNode, useEffect, useState } from 'react';
import {
  CAPTURE_PERIOD_OPTIONS,
  isVisualFlowTypeValue,
  isVisualScreenTypeValue,
  isVisualPlatformValue,
  isVisualUiElementValue,
  SCREEN_LANGUAGE_OPTIONS,
  VISUAL_PLATFORM_LABELS,
  VISUAL_FLOW_TYPE_LABELS,
  VISUAL_SCREEN_TYPE_LABELS,
  VISUAL_UI_ELEMENT_LABELS,
} from './visualTaxonomy';

const storageKey = 'darun.visual.filters.v1';

export function savedFilter(href: string) {
  const [path, query] = href.split('?');
  if (path !== '/' && path !== '/flows' && path !== '/apps') return null;
  const input = new URLSearchParams(query);
  const params = new URLSearchParams();
  const labels = [path === '/' ? '화면' : path === '/flows' ? '플로' : '앱'];
  function add(key: string, label?: string) {
    const value = input.get(key)?.trim();
    if (!value) return;
    params.set(key, value);
    labels.push(label ?? value);
  }
  add('q', `검색어 ‘${input.get('q')?.trim()}’`);
  add('product', `지정 앱 ${input.get('product')?.trim()}`);
  const platform = input.get('platform');
  if (path !== '/apps' && isVisualPlatformValue(platform)) add('platform', VISUAL_PLATFORM_LABELS[platform]);
  const flow = input.get('flowType');
  if (path === '/flows' && isVisualFlowTypeValue(flow)) add('flowType', VISUAL_FLOW_TYPE_LABELS[flow]);
  if (path === '/flows') {
    const from = input.get('fromScreenType');
    const to = input.get('toScreenType');
    if (isVisualScreenTypeValue(from) && isVisualScreenTypeValue(to)) {
      add('fromScreenType', `출발 ${VISUAL_SCREEN_TYPE_LABELS[from]}`);
      add('toScreenType', `도착 ${VISUAL_SCREEN_TYPE_LABELS[to]}`);
    }
  }
  if (path === '/') {
    const screen = input.get('screenType');
    const element = input.get('element');
    if (isVisualScreenTypeValue(screen)) add('screenType', VISUAL_SCREEN_TYPE_LABELS[screen]);
    if (isVisualUiElementValue(element)) add('element', VISUAL_UI_ELEMENT_LABELS[element]);
    const period = input.get('capturePeriod');
    const language = input.get('screenLanguage');
    add('capturePeriod', CAPTURE_PERIOD_OPTIONS.find(option => option.value === period)?.label);
    add('screenLanguage', SCREEN_LANGUAGE_OPTIONS.find(option => option.value === language)?.label);
    if (input.get('view') === 'screenshots') params.set('view', 'screenshots');
  }
  return labels.length > 1 ? { href: path + '?' + params.toString(), label: labels.join(' · ') } : null;
}

function readFilters() {
  const stored: unknown = JSON.parse(localStorage.getItem(storageKey) ?? '[]');
  if (!Array.isArray(stored)) throw new Error('Invalid filters');
  return stored.filter(
    (item): item is SavedCondition =>
      item &&
      typeof item.href === 'string' &&
      savedFilter(item.href)?.href === item.href &&
      Number.isSafeInteger(item.checked) &&
      item.checked > 0
  );
}

type SavedCondition = { href: string; checked: number };
export const PublicationWindow = createContext<{ since: number; openedAt: number } | null>(null);
export function SavedFilters({ href, children, ready }: { href?: string; children: ReactNode; ready: boolean }) {
  const [openedAt] = useState(Date.now);
  const [saved, setSaved] = useState<SavedCondition[]>([]);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    function refresh() {
      try {
        setSaved(readFilters());
        setFailed(false);
      } catch {
        setFailed(true);
      }
    }
    refresh();
    window.addEventListener('storage', refresh);
    return () => window.removeEventListener('storage', refresh);
  }, []);
  const current = href ? savedFilter(href) : null;
  const active = saved.find(item => item.href === current?.href);
  function change(url: string, add: boolean) {
    try {
      const all = readFilters();
      const others = all.filter(item => item.href !== url);
      const next = add
        ? [{ href: url, checked: Math.max(openedAt, all.find(item => item.href === url)?.checked ?? 0) }, ...others]
        : others;
      localStorage.setItem(storageKey, JSON.stringify(next));
      setSaved(next);
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }

  return (
    <>
      {(current || saved.length > 0 || failed) && (
        <section aria-label="저장한 탐색 조건" className="flex flex-wrap items-center gap-2 text-sm">
          {current && (!active || current.href.startsWith('/apps?')) && ready && (
            <Button
              type="button"
              variant="shadow"
              color="secondary"
              size="sm"
              className="min-h-11 gap-1.5 pointer-fine:min-h-9"
              onClick={() => change(current.href, true)}
            >
              {!active && <Bookmark size={16} aria-hidden="true" className="shrink-0" />}
              {active ? '새 항목 확인 완료' : '현재 조건 저장'}
            </Button>
          )}
          {saved.length > 0 && <h2 className="font-semibold text-muted-foreground">저장한 조건</h2>}
          {saved.map(({ href: url }) => {
            const label = savedFilter(url)?.label;
            return (
              <div
                key={url}
                className="flex min-w-0 max-w-full items-center rounded-full border border-border bg-background"
              >
                <Link
                  href={url}
                  aria-current={url === current?.href ? 'page' : undefined}
                  className={`${focusRingClassName} flex min-h-11 min-w-0 items-center rounded-full pl-4 font-medium text-foreground hover:underline pointer-fine:min-h-9`}
                >
                  <span className="truncate">{label}</span>
                </Link>
                <button
                  type="button"
                  className={`${focusRingClassName} flex min-h-11 w-10 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:text-foreground pointer-fine:min-h-9`}
                  aria-label={label + ' 저장 삭제'}
                  onClick={() => change(url, false)}
                >
                  <X size={14} aria-hidden="true" />
                </button>
              </div>
            );
          })}
          {failed && <p role="alert">이 기기에서 저장한 조건을 읽거나 변경할 수 없어요.</p>}
        </section>
      )}
      <PublicationWindow.Provider
        value={active && active.href.startsWith('/apps?') ? { since: active.checked, openedAt } : null}
      >
        {children}
      </PublicationWindow.Provider>
    </>
  );
}

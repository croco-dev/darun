import { summarizeDescription } from '@/utils/description';
import { RANKED_TIERS, type TierValue } from '@/utils/tier';
import type { SupabaseClient } from '@supabase/supabase-js';

export const APPS_PAGE_SIZE = 24;
const APPS_COUNT_TIMEOUT_MS = 5000;

export const APPS_SELECT = `
  id,
  name,
  description,
  icon_url,
  tiers (
    tier
  )
`;

type AppTierRow = {
  tier: number | null;
};

export type AppListRow = {
  id: string;
  name: string;
  description: string | null;
  icon_url: string | null;
  tiers: AppTierRow | null;
};

export type AppListItem = {
  id: string;
  name: string;
  /** A short summary; the full text stays on the detail page. */
  description: string | null;
  iconUrl: string | null;
  tier: TierValue;
};

export type AppsCursor = Pick<AppListItem, 'name' | 'id'> & {
  /** Set once the full list has passed the apps with a tier and continues with apps waiting for review. */
  pending?: true;
};

export function mapAppListRow(app: AppListRow): AppListItem {
  return {
    id: app.id,
    name: app.name,
    description: summarizeDescription(app.description),
    iconUrl: app.icon_url,
    tier: app.tiers?.tier ?? null,
  };
}

export function normalizeAppsSearchTerm(value: string) {
  return value.normalize('NFC').trim();
}

export function escapeAppsSearchQuery(value: string) {
  return value
    .replaceAll('\\', String.raw`\\`)
    .replaceAll('%', String.raw`\%`)
    .replaceAll('_', String.raw`\_`);
}

/** One condition per word; an app is found when every word is in its name, however it is spaced, or its description. */
export function buildAppsSearchFilters(searchTerm: string) {
  const words = searchTerm.split(/\s+/).filter(Boolean);
  return words.map(word => {
    // Escape pattern literals first, then quote the whole pattern for PostgREST's OR grammar.
    const namePattern = Array.from(word, escapeRegexCharacter).join(String.raw`\s*`);
    const descriptionPattern = `%${escapeAppsSearchQuery(word)}%`;
    return `name.imatch.${quotePostgrestValue(namePattern)},description.ilike.${quotePostgrestValue(descriptionPattern)}`;
  });
}

function escapeRegexCharacter(character: string) {
  return character.replace(/[\\^$.*+?()[\]{}|]/, String.raw`\$&`);
}

function quotePostgrestValue(value: string) {
  const escaped = value.replaceAll('\\', String.raw`\\`).replaceAll('"', String.raw`\"`);
  return `"${escaped}"`;
}

// A second alias keeps the displayed `tiers` embed intact while filtering on the same one-to-one row.
const PENDING_REVIEW_EMBED = 'assigned_tier:tiers()';
const ASSIGNED_TIER_EMBED = 'assigned_tier:tiers!inner(tier)';

type TierFilterable<Query> = {
  filter(column: string, operator: string, value: unknown): Query;
};

/** `undefined` keeps every app, `null` keeps apps without a tier row, a number keeps apps assigned that tier. */
export function selectWithTierFilter(columns: string, tier: TierValue | undefined) {
  if (tier === undefined) return columns;
  return `${columns},${tier === null ? PENDING_REVIEW_EMBED : ASSIGNED_TIER_EMBED}`;
}

export function filterByTier<Query extends TierFilterable<Query>>(query: Query, tier: TierValue | undefined): Query {
  if (tier === undefined) return query;
  return tier === null ? query.filter('assigned_tier', 'is', null) : query.filter('assigned_tier.tier', 'eq', tier);
}

type AppGroup = TierValue | 'assigned';

/** The full list shows apps with a tier first and apps waiting for review after them, each group by name. */
const FULL_LIST_GROUPS: readonly AppGroup[] = ['assigned', null];

export async function fetchAppsPage(
  supabase: SupabaseClient,
  { after, searchTerm = '', tier }: { after?: AppsCursor | null; searchTerm?: string; tier?: TierValue } = {}
) {
  const searchFilters = buildAppsSearchFilters(normalizeAppsSearchTerm(searchTerm));
  const isFullList = tier === undefined;
  const allGroups = isFullList ? FULL_LIST_GROUPS : [tier];
  const groups = after?.pending ? allGroups.slice(-1) : allGroups;
  const countsWithRows = !after && !isFullList;

  function selectApps(columns: string, options?: { head?: boolean; count?: 'exact' }) {
    return searchFilters.reduce((query, filter) => query.or(filter), supabase.from('apps').select(columns, options));
  }

  async function readGroup(group: AppGroup, boundary: AppsCursor | null, limit: number) {
    const options = countsWithRows ? ({ count: 'exact' } as const) : undefined;
    let query =
      group === 'assigned'
        ? selectApps(`${APPS_SELECT},${ASSIGNED_TIER_EMBED}`, options)
        : filterByTier(selectApps(selectWithTierFilter(APPS_SELECT, group), options), group);
    if (boundary) {
      const name = quotePostgrestValue(boundary.name);
      const id = quotePostgrestValue(boundary.id);
      query = query.or(`name.gt.${name},and(name.eq.${name},id.gt.${id})`);
    }
    const result = await query
      .order('name', { ascending: true })
      .order('id', { ascending: true })
      .limit(limit)
      .overrideTypes<AppListRow[], { merge: false }>();
    if (result.error) throw new Error(result.error.message);
    return { rows: result.data ?? [], count: result.count };
  }

  async function readRows() {
    const rows: AppListRow[] = [];
    let count: number | null = null;
    let pendingStart = Infinity;
    for (const [index, group] of groups.entries()) {
      const page = await readGroup(group, index === 0 ? (after ?? null) : null, APPS_PAGE_SIZE + 1 - rows.length);
      if (isFullList && group === null) pendingStart = rows.length;
      rows.push(...page.rows);
      count = page.count;
      if (rows.length > APPS_PAGE_SIZE) break;
    }
    return { rows, count, pendingStart };
  }

  const countController = countsWithRows ? null : new AbortController();
  const countTimer = countController ? setTimeout(() => countController.abort(), APPS_COUNT_TIMEOUT_MS) : undefined;

  try {
    const countRequest = countController
      ? filterByTier(selectApps(selectWithTierFilter(APPS_SELECT, tier), { head: true, count: 'exact' }), tier)
          .abortSignal(countController.signal)
          .then(
            ({ count, error }) => (error ? null : count),
            () => null
          )
      : null;
    const { rows, count, pendingStart } = await readRows();
    // Rows after the first page remain usable when the independent count request fails or times out.
    const totalCount = countRequest ? await countRequest : (count ?? 0);
    if (totalCount === null && !after) throw new Error('App count unavailable');

    const last = rows[APPS_PAGE_SIZE - 1];
    const nextCursor: AppsCursor | null =
      rows.length > APPS_PAGE_SIZE
        ? { name: last.name, id: last.id, ...(APPS_PAGE_SIZE > pendingStart && { pending: true as const }) }
        : null;
    return { apps: rows.slice(0, APPS_PAGE_SIZE).map(mapAppListRow), totalCount, nextCursor };
  } finally {
    clearTimeout(countTimer);
    countController?.abort();
  }
}

export function appendNewApps(current: AppListItem[], incoming: AppListItem[]) {
  const seen = new Set(current.map(app => app.id));
  return [...current, ...incoming.filter(app => !seen.has(app.id))];
}

export type TierCounts = Record<(typeof RANKED_TIERS)[number], number>;

/** Counts reviewed apps per ranking tab; apps still waiting for review are not part of the ranking. */
export async function fetchTierCounts(supabase: SupabaseClient): Promise<TierCounts> {
  const counts = await Promise.all(
    RANKED_TIERS.map(async tier => {
      const { count, error } = await filterByTier(
        supabase.from('apps').select(selectWithTierFilter('id', tier), { head: true, count: 'exact' }),
        tier
      );
      if (error || count === null) throw new Error(error?.message ?? 'Tier count unavailable');
      return [tier, count] as const;
    })
  );
  return Object.fromEntries(counts) as TierCounts;
}

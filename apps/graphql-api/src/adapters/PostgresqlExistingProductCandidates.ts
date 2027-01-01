import { companies } from '@darun/companies-datasource';
import { productInvalidArgs } from '@darun/products-domain';
import { normalizeResearchRequestUrl } from '@darun/products-domain/research';
import { databaseReadFailed, Drizzle, DrizzleToken } from '@darun/provider-database';
import { and, asc, count, eq, gt, or, sql } from 'drizzle-orm';
import { Inject, Service } from 'typedi';
import { isIP } from 'node:net';
import { productLinks } from '../../../../libs/products/datasource/src/entities/ProductLinksSchema';
import { products } from '../../../../libs/products/datasource/src/entities/ProductSchema';
import { publicProduct } from '../../../../libs/products/datasource/src/repositories/publicProduct';
import { comparableName, isRegisteredName } from '../../../../libs/products/datasource/src/repositories/registeredName';
import { officialUrlSuggestions as suggestions } from './SearchCandidatesSchema';

const candidateLimit = 10;
const linksPerCandidate = 5;
const linkBatchSize = 128;
const lookupBudgetMs = 8_000;

type Candidate = {
  id: string;
  slug: string;
  name: string;
  published: boolean;
  companyName: string | null;
  matchesName: boolean;
  matchesUrl: boolean;
  links: { id: string; title: string; url: string }[];
};

type QueryExecutor = Pick<Drizzle, 'execute'>;
type CatalogLink = { id: string; linkId: string; link: string; byName: boolean };

/** People type "Claude (클로드)" for a service registered as "Claude", so each part is looked up on its own. */
function enteredNames(name: string) {
  const whole = name.normalize('NFC').replace(/\s+/g, '');
  const [, outside, inside] = /^(.*)\(([^()]*)\)$/.exec(whole) ?? [];
  return [whole, outside, inside].filter(part => !!part);
}

function candidateNameMatches(name: string | null) {
  const matches = enteredNames(name ?? '').map(part => isRegisteredName(sql`p.name`, part, comparableName));
  return or(...matches) ?? sql`false`;
}

function comparableUrl(value: string) {
  try {
    const url = new URL(value);
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) return null;
    url.hash = '';
    return url.href.replace(/%[a-f\d]{2}/gi, escape => escape.toUpperCase());
  } catch {
    return null;
  }
}

async function applyRemainingLookupTime(db: QueryExecutor, deadline: number) {
  const remaining = Math.floor(deadline - performance.now());
  if (remaining <= 0) throw new Error('Product candidate lookup timed out');
  const timeout = `${remaining}ms`;
  await db.execute(sql`select set_config('statement_timeout', ${timeout}, true)`);
}

function catalogHostnameFilter(hostnames: readonly string[]) {
  // Ordinary ASCII hostnames can be narrowed in SQL. Leave unusual spellings for the same URL parser as the input.
  if (hostnames.some(hostname => !/^[a-z0-9.-]+$/.test(hostname) || isIP(hostname))) return sql``;
  const listed = sql.join(
    hostnames.map(hostname => sql`${hostname}`),
    sql`, `
  );
  return sql`where host.value is null or host.value in (${listed}) or host.value ~ '[^a-z0-9.-]'`;
}

// A site answers on its bare and www hosts alike, and people type either one ("notion.so" for www.notion.so).
function siteHostname(hostname: string) {
  return hostname.replace(/^www\./, '');
}

function sameSiteUrl(value: string) {
  const url = comparableUrl(value);
  if (!url) return null;
  const parsed = new URL(url);
  parsed.hostname = siteHostname(parsed.hostname);
  return parsed.href;
}

function catalogLinks(hostnames: readonly string[]) {
  const linkHostname = sql`lower(substring(btrim(l.link) from '^[Hh][Tt][Tt][Pp][Ss]?://([^:/?#]+)') collate "C")`;
  return sql`(
    select l.* from ${productLinks} l
    cross join lateral (select ${linkHostname} as value) host
    ${catalogHostnameFilter(hostnames)}
  ) l`;
}

async function matchingCatalogLinks(db: QueryExecutor, name: string | null, officialUrl: string, deadline: number) {
  const hostname = new URL(officialUrl).hostname;
  const target = sameSiteUrl(officialUrl);
  if (!target) return [];
  const site = siteHostname(hostname);
  const byName = candidateNameMatches(name);

  const hits = new Map<string, string>();
  let boundary: CatalogLink | undefined;
  do {
    await applyRemainingLookupTime(db, deadline);
    const after = boundary
      ? sql`where (${byName}, p.id, l.id) < (${boundary.byName}::boolean, ${boundary.id}::text, ${boundary.linkId}::text)`
      : sql``;
    const links = await db.execute<CatalogLink>(sql`
      select p.id, l.id as "linkId", l.link, ${byName} as "byName"
      from ${products} p
      join ${catalogLinks([site, `www.${site}`])} on l.product_id = p.id
      ${after}
      order by "byName" desc, p.id desc, l.id desc
      limit ${linkBatchSize}
    `);
    for (const row of links) {
      if (hits.has(row.id) || sameSiteUrl(row.link) !== target) continue;
      hits.set(row.id, row.linkId);
      if (hits.size > candidateLimit) break;
    }
    boundary = links.length === linkBatchSize ? links[links.length - 1] : undefined;
  } while (boundary && hits.size <= candidateLimit);
  return [...hits].map(([product_id, link_id]) => ({ product_id, link_id }));
}

async function readCandidates(
  db: QueryExecutor,
  name: string | null,
  matches: { product_id: string; link_id: string }[]
) {
  const byName = candidateNameMatches(name);
  const rows = await db.execute<Candidate>(sql`
    with matched_urls as (
      select * from jsonb_to_recordset(${JSON.stringify(matches)}::jsonb) as u(product_id text, link_id text)
    ),
    ranked as (
      select p.id, p.slug, p.name, p.owned_company_id, p.published_at is not null as published,
        ${byName} as by_name, u.link_id is not null as by_url, u.link_id
      from ${products} p
      left join matched_urls u on u.product_id = p.id
      where ${byName} or u.link_id is not null
      order by by_url desc, by_name desc, p.id desc
      limit ${candidateLimit + 1}
    )
    select p.id, p.slug, p.name, p.published, c.name as "companyName",
      p.by_name as "matchesName", p.by_url as "matchesUrl",
      coalesce((
        select jsonb_agg(jsonb_build_object('id', registered.id, 'title', registered.title, 'url', registered.link)
          order by registered.matched desc, registered.id desc)
        from (
          select l.id, l.title, l.link, coalesce(l.id = p.link_id, false) as matched
          from ${productLinks} l
          where l.product_id = p.id
          order by matched desc, l.id desc
          limit ${linksPerCandidate}
        ) registered
      ), '[]'::jsonb) as links
    from ranked p
    left join ${companies} c on c.id = p.owned_company_id
    order by p.by_url desc, p.by_name desc, p.id desc
  `);
  return { items: rows.slice(0, candidateLimit), hasMore: rows.length > candidateLimit };
}

@Service()
export class PostgresqlExistingProductCandidates {
  constructor(@Inject(DrizzleToken) private readonly db: Drizzle) {}

  async lookupOfficialUrl(input: string, senderHash?: string) {
    const url = comparableUrl(input);
    if (!url) throw productInvalidArgs('공식 사이트 주소를 확인해 주세요.');
    const site = siteHostname(new URL(url).hostname);
    const target = sameSiteUrl(url);
    const research = normalizeResearchRequestUrl(url);
    const canSuggest = research.ok && research.url === url;
    return this.db
      .transaction(async tx => {
        const deadline = performance.now() + lookupBudgetMs;
        const exact = new Map<string, string>();
        const related = new Map<string, string>();
        let after: string | undefined;
        do {
          await applyRemainingLookupTime(tx, deadline);
          const rows: { id: string; slug: string; name: string; link: string }[] = await tx.execute(sql`
          select l.id, ${products.slug}, ${products.name}, l.link
          from ${products} join ${catalogLinks([site, `www.${site}`])} on l.product_id = ${products.id}
          where ${publicProduct} and l.role = 'official' ${after ? sql`and l.id > ${after}` : sql``}
          order by l.id limit ${linkBatchSize}
        `);
          for (const row of rows) {
            const link = sameSiteUrl(row.link);
            if (link === target) {
              exact.set(row.slug, row.name);
              related.delete(row.slug);
            } else if (
              link &&
              !exact.has(row.slug) &&
              related.size < candidateLimit &&
              new URL(link).hostname === site
            ) {
              related.set(row.slug, row.name);
            }
            if (exact.size === candidateLimit) break;
          }
          after = rows.length === linkBatchSize ? rows[rows.length - 1].id : undefined;
        } while (after && exact.size < candidateLimit);
        const matches = Array.from(exact, ([slug, name]) => ({ slug, name, exact: true }));
        for (const [slug, name] of related) matches.push({ slug, name, exact: false });
        if (exact.size) return { matches, canSuggest: false };
        if (senderHash) {
          if (!canSuggest) throw productInvalidArgs('공개 홈페이지 주소를 확인해 주세요.');
          await applyRemainingLookupTime(tx, deadline);
          await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${senderHash},0))`);
          const [recent] = await tx
            .select({ total: count() })
            .from(suggestions)
            .where(
              and(
                eq(suggestions.senderHash, senderHash),
                gt(suggestions.createdAt, sql`statement_timestamp() - interval '1 minute'`)
              )
            );
          if (recent.total >= 10) throw productInvalidArgs('잠시 후 다시 제보해 주세요.');
          await tx.insert(suggestions).values({ url, senderHash }).onConflictDoNothing({ target: suggestions.url });
        }
        return { matches, canSuggest };
      })
      .catch((error: unknown) => {
        if (error instanceof Error && 'code' in error && error.code === 'product/invalid-args') throw error;
        throw databaseReadFailed(error);
      });
  }

  pendingSuggestions() {
    return this.db
      .select({ id: suggestions.id, url: suggestions.url })
      .from(suggestions)
      .orderBy(asc(suggestions.createdAt), asc(suggestions.id))
      .limit(20);
  }

  async finishSuggestion(id: string) {
    await this.db.delete(suggestions).where(eq(suggestions.id, id));
    return true;
  }

  async find(name: string | null, officialUrl: string | null) {
    try {
      return await this.db.transaction(
        async tx => {
          const deadline = performance.now() + lookupBudgetMs;
          const matches = officialUrl ? await matchingCatalogLinks(tx, name, officialUrl, deadline) : [];
          await applyRemainingLookupTime(tx, deadline);
          return readCandidates(tx, name, matches);
        },
        { isolationLevel: 'repeatable read', accessMode: 'read only' }
      );
    } catch (error) {
      throw databaseReadFailed(error);
    }
  }
}

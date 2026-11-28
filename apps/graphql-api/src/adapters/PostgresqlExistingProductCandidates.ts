import { companies } from '@darun/companies-datasource';
import { databaseReadFailed, Drizzle, DrizzleToken } from '@darun/provider-database';
import { sql } from 'drizzle-orm';
import { Inject, Service } from 'typedi';
import { isIP } from 'node:net';
import { productLinks } from '../../../../libs/products/datasource/src/entities/ProductLinksSchema';
import { products } from '../../../../libs/products/datasource/src/entities/ProductSchema';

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

function candidateNameMatches(name: string | null) {
  return sql`coalesce(lower(btrim(p.name)) = lower(${name}), false)`;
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

function catalogHostnameFilter(hostname: string) {
  // Ordinary ASCII hostnames can be narrowed in SQL. Leave unusual spellings for the same URL parser as the input.
  if (!/^[a-z0-9.-]+$/.test(hostname) || isIP(hostname)) return sql``;
  return sql`where host.value is null or host.value = ${hostname} or host.value ~ '[^a-z0-9.-]'`;
}

async function matchingCatalogLinks(db: QueryExecutor, name: string | null, officialUrl: string, deadline: number) {
  const hostname = new URL(officialUrl).hostname;
  const target = comparableUrl(officialUrl);
  if (!target) return [];
  const byName = candidateNameMatches(name);
  const linkHostname = sql`lower(substring(btrim(l.link) from '^[Hh][Tt][Tt][Pp][Ss]?://([^:/?#]+)') collate "C")`;
  const hostFilter = catalogHostnameFilter(hostname);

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
      join (
        select l.*
        from ${productLinks} l
        cross join lateral (select ${linkHostname} as value) host
        ${hostFilter}
      ) l on l.product_id = p.id
      ${after}
      order by "byName" desc, p.id desc, l.id desc
      limit ${linkBatchSize}
    `);
    for (const row of links) {
      if (hits.has(row.id) || comparableUrl(row.link) !== target) continue;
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

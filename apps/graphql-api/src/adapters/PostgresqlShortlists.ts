import { Drizzle, DrizzleToken } from '@darun/provider-database';
import { and, asc, count, eq, gt, inArray, not, or, sql } from 'drizzle-orm';
import { Inject, Service } from 'typedi';
import { createHash, randomBytes } from 'node:crypto';
import { products } from '../../../../libs/products/datasource/src/entities/ProductSchema';
import { publicProduct } from '../../../../libs/products/datasource/src/repositories/publicProduct';
import { shortlistItemLimit, shortlistItems, shortlists } from './ShortlistsSchema';

function sha256(value: string) {
  return createHash('sha256').update(value).digest('hex');
}

function deriveShortlistViewToken(addToken: string) {
  return sha256(`darun:shortlist/derive-view:${addToken}`);
}

function hashAddToken(addToken: string) {
  return sha256(`darun:shortlist/add-token:${addToken}`);
}

function hashViewToken(viewToken: string) {
  return sha256(`darun:shortlist/view-token:${viewToken}`);
}

@Service()
export class PostgresqlShortlists {
  constructor(@Inject(DrizzleToken) private readonly db: Drizzle) {}

  async create(slugs: [string, string], creatorHash: string): Promise<string | null> {
    return this.db.transaction(async tx => {
      await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${creatorHash},0))`);
      const [recent] = await tx
        .select({ total: count() })
        .from(shortlists)
        .where(
          and(
            eq(shortlists.creatorHash, creatorHash),
            gt(shortlists.createdAt, sql`statement_timestamp() - interval '1 hour'`)
          )
        );
      if (recent.total >= 10) return null;
      const linked = await tx
        .select({ id: products.id, slug: products.slug })
        .from(products)
        .where(and(inArray(products.slug, slugs), publicProduct))
        .for('share');
      const productIdBySlug = new Map(linked.map(item => [item.slug, item.id]));
      const productIds: string[] = [];
      for (const slug of slugs) {
        const productId = productIdBySlug.get(slug);
        if (!productId) return null;
        productIds.push(productId);
      }
      const addToken = randomBytes(32).toString('hex');
      const [saved] = await tx
        .insert(shortlists)
        .values({
          creatorHash,
          addTokenHash: hashAddToken(addToken),
          viewTokenHash: hashViewToken(deriveShortlistViewToken(addToken)),
        })
        .returning({ id: shortlists.id });
      await tx.insert(shortlistItems).values(productIds.map(productId => ({ shortlistId: saved.id, productId })));
      return addToken;
    });
  }

  async read(shareToken: string) {
    return this.db.transaction(async tx => {
      const addTokenHash = hashAddToken(shareToken);
      const [list] = await tx
        .select({ id: shortlists.id, addTokenHash: shortlists.addTokenHash })
        .from(shortlists)
        .where(or(eq(shortlists.addTokenHash, addTokenHash), eq(shortlists.viewTokenHash, hashViewToken(shareToken))));
      if (!list) return null;
      const canAdd = list.addTokenHash === addTokenHash;
      const items = await tx
        .select({ productId: products.id, slug: products.slug, name: products.name, reason: shortlistItems.reason })
        .from(shortlistItems)
        .innerJoin(products, eq(shortlistItems.productId, products.id))
        .where(and(eq(shortlistItems.shortlistId, list.id), publicProduct))
        .orderBy(asc(shortlistItems.id))
        .for('share');
      return {
        viewToken: canAdd ? deriveShortlistViewToken(shareToken) : shareToken,
        canAdd,
        items,
      };
    });
  }

  async addItem(shareToken: string, slug: string, reason: string): Promise<boolean | null> {
    return this.db.transaction(async tx => {
      const [list] = await tx
        .select({ id: shortlists.id })
        .from(shortlists)
        .where(eq(shortlists.addTokenHash, hashAddToken(shareToken)))
        .for('update');
      if (!list) return null;
      const [product] = await tx
        .select({ id: products.id })
        .from(products)
        .where(and(eq(products.slug, slug), publicProduct))
        .for('share');
      if (!product) return null;
      const [existing] = await tx
        .select({ productId: shortlistItems.productId })
        .from(shortlistItems)
        .where(and(eq(shortlistItems.shortlistId, list.id), eq(shortlistItems.productId, product.id)));
      if (existing) return false;
      const [total] = await tx
        .select({ value: count() })
        .from(shortlistItems)
        .where(eq(shortlistItems.shortlistId, list.id));
      if (total.value >= shortlistItemLimit) {
        const [hidden] = await tx
          .select({ id: shortlistItems.id })
          .from(shortlistItems)
          .innerJoin(products, eq(products.id, shortlistItems.productId))
          .where(and(eq(shortlistItems.shortlistId, list.id), not(publicProduct)))
          .orderBy(asc(shortlistItems.id))
          .limit(1)
          .for('share');
        if (!hidden) return null;
        await tx.delete(shortlistItems).where(eq(shortlistItems.id, hidden.id));
      }
      await tx.insert(shortlistItems).values({ shortlistId: list.id, productId: product.id, reason });
      return true;
    });
  }
}

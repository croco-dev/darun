import { Drizzle, DrizzleToken } from '@darun/provider-database';
import { and, asc, count, eq, inArray, or } from 'drizzle-orm';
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

  async create(slugs: [string, string]): Promise<string | null> {
    return this.db.transaction(async tx => {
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
        .select({ slug: products.slug, name: products.name, reason: shortlistItems.reason })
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
      if (total.value >= shortlistItemLimit) return null;
      await tx.insert(shortlistItems).values({ shortlistId: list.id, productId: product.id, reason });
      return true;
    });
  }
}

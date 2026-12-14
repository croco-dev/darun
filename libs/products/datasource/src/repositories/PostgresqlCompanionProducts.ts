import { Drizzle, DrizzleToken } from '@darun/provider-database';
import { and, eq, sql } from 'drizzle-orm';
import { Inject, Service } from 'typedi';
import { companionProducts } from '../entities/CompanionProductSchema';
import { products } from '../entities/ProductSchema';
import { isPublicProductId, publicProduct } from './publicProduct';

@Service()
export class PostgresqlCompanionProducts {
  constructor(@Inject(DrizzleToken) private readonly db: Drizzle) {}

  async adminBySlug(slug: string) {
    const [product] = await this.db.select({ productId: products.id }).from(products).where(eq(products.slug, slug));
    if (!product) return null;
    const items = await this.db
      .select({
        productId: products.id,
        name: products.name,
        slug: products.slug,
        context: companionProducts.context,
        integrationDetails: companionProducts.integrationDetails,
        isPublished: sql<boolean>`${publicProduct}`,
      })
      .from(companionProducts)
      .innerJoin(products, eq(products.id, companionProducts.companionProductId))
      .where(eq(companionProducts.productId, product.productId))
      .orderBy(products.name, products.id);
    return { productId: product.productId, items };
  }

  async publicBySlug(slug: string) {
    const [product] = await this.db
      .select({ id: products.id })
      .from(products)
      .where(and(eq(products.slug, slug), publicProduct));
    if (!product) return [];
    return this.db
      .select({
        productId: products.id,
        name: products.name,
        slug: products.slug,
        context: companionProducts.context,
        integrationDetails: companionProducts.integrationDetails,
        isPublished: sql<boolean>`${publicProduct}`,
      })
      .from(companionProducts)
      .innerJoin(products, eq(products.id, companionProducts.companionProductId))
      .where(
        and(eq(companionProducts.productId, product.id), isPublicProductId(companionProducts.productId), publicProduct)
      )
      .orderBy(products.name, products.id);
  }

  async add(input: {
    productId: string;
    companionProductId: string;
    context: string;
    integrationDetails: string | null;
  }) {
    const inserted = await this.db
      .insert(companionProducts)
      .values(input)
      .onConflictDoNothing()
      .returning({ productId: companionProducts.productId });
    return inserted.length > 0;
  }

  async remove(productId: string, companionProductId: string) {
    const deleted = await this.db
      .delete(companionProducts)
      .where(
        and(eq(companionProducts.productId, productId), eq(companionProducts.companionProductId, companionProductId))
      )
      .returning({ productId: companionProducts.productId });
    return deleted.length > 0;
  }
}

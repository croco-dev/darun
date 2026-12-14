import { Drizzle, DrizzleToken } from '@darun/provider-database';
import { and, asc, eq, isNotNull, sql } from 'drizzle-orm';
import { Inject, Service } from 'typedi';
import { magazines } from '../../../../libs/magazines/datasource/src/entities/MagazineSchema';
import { products } from '../../../../libs/products/datasource/src/entities/ProductSchema';
import { visualGuides } from '../../../../libs/products/datasource/src/entities/VisualGuidesSchema';
import { isPublicVisualGuide } from '../../../../libs/products/datasource/src/repositories/PostgresqlVisualGuides';
import { publicProduct } from '../../../../libs/products/datasource/src/repositories/publicProduct';
import { HomeDiscoveryResourceKind, homeGoalResources, type HomeDiscoveryGoal } from './HomeGoalResourcesSchema';

const publicMagazine = isNotNull(magazines.publishedAt);
type Selection = Omit<typeof homeGoalResources.$inferInsert, 'reference'>;

@Service()
export class PostgresqlHomeGoalResources {
  constructor(@Inject(DrizzleToken) private readonly db: Drizzle) {}

  async listPublic(goal: HomeDiscoveryGoal, locale: 'ko' | 'en') {
    const resources = await this.db
      .select({
        kind: homeGoalResources.kind,
        slug: sql<string | null>`coalesce(${products.slug}, ${magazines.slug}, ${visualGuides.slug})`,
        title: sql<string | null>`coalesce(${products.name}, ${magazines.title}, ${visualGuides.title})`,
        reason: locale === 'en' ? homeGoalResources.reasonEn : homeGoalResources.reasonKo,
      })
      .from(homeGoalResources)
      .leftJoin(
        products,
        and(
          eq(homeGoalResources.kind, HomeDiscoveryResourceKind.SERVICE),
          eq(homeGoalResources.reference, products.id),
          publicProduct
        )
      )
      .leftJoin(
        magazines,
        and(
          eq(homeGoalResources.kind, HomeDiscoveryResourceKind.MAGAZINE),
          eq(homeGoalResources.reference, magazines.id),
          publicMagazine
        )
      )
      .leftJoin(
        visualGuides,
        and(
          eq(homeGoalResources.kind, HomeDiscoveryResourceKind.VISUAL_GUIDE),
          eq(homeGoalResources.reference, visualGuides.slug),
          isPublicVisualGuide(this.db)
        )
      )
      .where(eq(homeGoalResources.goal, goal))
      .orderBy(asc(homeGoalResources.kind), asc(homeGoalResources.reference));
    return resources.flatMap(({ kind, slug, title, reason }) =>
      slug === null || title === null ? [] : [{ kind, slug, title, reason }]
    );
  }

  listAdmin(goal: HomeDiscoveryGoal) {
    return this.db
      .select()
      .from(homeGoalResources)
      .where(eq(homeGoalResources.goal, goal))
      .orderBy(asc(homeGoalResources.kind), asc(homeGoalResources.reference));
  }

  async save(selection: Selection) {
    const { kind, slug, reasonKo, reasonEn } = selection;
    const [source] = await this.findPublicReference(kind, slug);
    if (!source) return null;
    const [resource] = await this.db
      .insert(homeGoalResources)
      .values({ ...selection, reference: source.reference })
      .onConflictDoUpdate({
        target: [homeGoalResources.goal, homeGoalResources.kind, homeGoalResources.reference],
        set: { slug, reasonKo, reasonEn },
      })
      .returning();
    return resource!;
  }

  private findPublicReference(kind: HomeDiscoveryResourceKind, slug: string) {
    switch (kind) {
      case HomeDiscoveryResourceKind.SERVICE:
        return this.db
          .select({ reference: products.id })
          .from(products)
          .where(and(eq(products.slug, slug), publicProduct));
      case HomeDiscoveryResourceKind.MAGAZINE:
        return this.db
          .select({ reference: magazines.id })
          .from(magazines)
          .where(and(eq(magazines.slug, slug), publicMagazine));
      case HomeDiscoveryResourceKind.VISUAL_GUIDE:
        return this.db
          .select({ reference: visualGuides.slug })
          .from(visualGuides)
          .where(and(eq(visualGuides.slug, slug), isPublicVisualGuide(this.db)));
    }
  }

  async remove(goal: HomeDiscoveryGoal, kind: HomeDiscoveryResourceKind, reference: string) {
    const removed = await this.db
      .delete(homeGoalResources)
      .where(
        and(
          eq(homeGoalResources.goal, goal),
          eq(homeGoalResources.kind, kind),
          eq(homeGoalResources.reference, reference)
        )
      )
      .returning({ reference: homeGoalResources.reference });
    return removed.length > 0;
  }
}

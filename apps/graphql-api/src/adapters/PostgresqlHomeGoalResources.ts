import { Drizzle, DrizzleToken } from '@darun/provider-database';
import { and, asc, eq, isNotNull, sql } from 'drizzle-orm';
import { GraphQLError } from 'graphql';
import { Inject, Service } from 'typedi';
import { magazines } from '../../../../libs/magazines/datasource/src/entities/MagazineSchema';
import { products } from '../../../../libs/products/datasource/src/entities/ProductSchema';
import { visualGuides } from '../../../../libs/products/datasource/src/entities/VisualGuidesSchema';
import { isPublicVisualGuide } from '../../../../libs/products/datasource/src/repositories/PostgresqlVisualGuides';
import { publicProduct } from '../../../../libs/products/datasource/src/repositories/publicProduct';
import { HomeDiscoveryResourceKind, homeGoalResources, type HomeDiscoveryGoal } from './HomeGoalResourcesSchema';

const publicMagazine = isNotNull(magazines.publishedAt);
const sourceSlug = sql<string>`coalesce(${products.slug}, ${magazines.slug}, ${visualGuides.slug})`;
const sourceTitle = sql<string>`coalesce(${products.name}, ${magazines.title}, ${visualGuides.title})`;
const guideReference = sql<string>`${visualGuides.id}::text`;
type Selection = Omit<typeof homeGoalResources.$inferInsert, 'reference'> & { slug: string; reference?: string };

@Service()
export class PostgresqlHomeGoalResources {
  constructor(@Inject(DrizzleToken) private readonly db: Drizzle) {}

  private list(goal: HomeDiscoveryGoal, onlyPublic: boolean) {
    return this.db
      .select({
        kind: homeGoalResources.kind,
        reference: homeGoalResources.reference,
        slug: sourceSlug,
        title: sourceTitle,
        reasonKo: homeGoalResources.reasonKo,
        reasonEn: homeGoalResources.reasonEn,
      })
      .from(homeGoalResources)
      .leftJoin(
        products,
        and(
          eq(homeGoalResources.kind, HomeDiscoveryResourceKind.SERVICE),
          eq(homeGoalResources.reference, products.id),
          onlyPublic ? publicProduct : undefined
        )
      )
      .leftJoin(
        magazines,
        and(
          eq(homeGoalResources.kind, HomeDiscoveryResourceKind.MAGAZINE),
          eq(homeGoalResources.reference, magazines.id),
          onlyPublic ? publicMagazine : undefined
        )
      )
      .leftJoin(
        visualGuides,
        and(
          eq(homeGoalResources.kind, HomeDiscoveryResourceKind.VISUAL_GUIDE),
          eq(homeGoalResources.reference, guideReference),
          onlyPublic ? isPublicVisualGuide(this.db) : undefined
        )
      )
      .where(and(eq(homeGoalResources.goal, goal), isNotNull(sourceSlug)))
      .orderBy(asc(homeGoalResources.kind), asc(sourceSlug));
  }

  async listPublic(goal: HomeDiscoveryGoal, locale: 'ko' | 'en') {
    return (await this.list(goal, true)).map(({ kind, reference, slug, title, reasonKo, reasonEn }) => ({
      kind,
      reference,
      slug,
      title,
      reason: locale === 'en' ? reasonEn : reasonKo,
    }));
  }

  listAdmin(goal: HomeDiscoveryGoal) {
    return this.list(goal, false);
  }

  async save({ goal, kind, slug, reference, reasonKo, reasonEn }: Selection) {
    const [source] = await this.findPublicReference(kind, slug);
    if (!source || (reference !== undefined && reference !== source.reference)) return null;
    if (reference !== undefined) {
      const [updated] = await this.db
        .update(homeGoalResources)
        .set({ reasonKo, reasonEn })
        .where(this.isSelected(goal, kind, reference))
        .returning();
      if (!updated) {
        throw new GraphQLError('이 목적에 등록되지 않은 자료입니다. 최신 목록을 확인해 주세요.', {
          extensions: { code: 'CONFLICT' },
        });
      }
      return { ...updated, slug };
    }
    const [resource] = await this.db
      .insert(homeGoalResources)
      .values({ goal, kind, reference: source.reference, reasonKo, reasonEn })
      .onConflictDoUpdate({
        target: [homeGoalResources.goal, homeGoalResources.kind, homeGoalResources.reference],
        set: { reasonKo, reasonEn },
      })
      .returning();
    return resource ? { ...resource, slug } : null;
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
          .select({ reference: visualGuides.id })
          .from(visualGuides)
          .where(and(eq(visualGuides.slug, slug), isPublicVisualGuide(this.db)));
    }
  }

  async remove(goal: HomeDiscoveryGoal, kind: HomeDiscoveryResourceKind, reference: string) {
    const removed = await this.db
      .delete(homeGoalResources)
      .where(this.isSelected(goal, kind, reference))
      .returning({ reference: homeGoalResources.reference });
    return removed.length > 0;
  }

  private isSelected(goal: HomeDiscoveryGoal, kind: HomeDiscoveryResourceKind, reference: string) {
    return and(
      eq(homeGoalResources.goal, goal),
      eq(homeGoalResources.kind, kind),
      eq(homeGoalResources.reference, reference)
    );
  }
}

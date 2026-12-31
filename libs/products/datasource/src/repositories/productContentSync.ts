import { eq, sql } from 'drizzle-orm';
import { Container, Token } from 'typedi';
import { productContentHistory, productContentSnapshot } from '../entities/ProductContentHistorySchema';
import { products } from '../entities/ProductSchema';
import {
  readProductDescriptionEvidenceSources,
  type ProductDescriptionSourceRows,
} from './PostgresqlProductDescriptionEvidenceAssembler';
import { nextProductPresentationRevision, productPublicRevision } from './productPublicRevision';
import type { ProductSourceTransaction } from './productSourceMutex';

export type ProductContentSource = ProductDescriptionSourceRows;
export interface ProductContentSyncRegistrar {
  register(
    tx: ProductSourceTransaction,
    input: {
      before: ProductContentSource;
      after: ProductContentSource;
      contentRevision: bigint;
      publicRevision: bigint;
    }
  ): Promise<void>;
}
// App composition owns cross-domain search/translation registration. No post-commit hook.
export const ProductContentSyncRegistrarToken = new Token<ProductContentSyncRegistrar>('ProductContentSyncRegistrar');

function sorted<T extends { id: string }>(rows: T[]): T[] {
  return [...rows].sort((a, b) => a.id.localeCompare(b.id));
}

function canonical(source: ProductContentSource): string {
  return JSON.stringify({
    product: {
      name: source.product.name,
      slug: source.product.slug,
      summary: source.product.summary,
      description: source.product.description,
      previousNames: [...source.product.previousNames].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)),
      categoryIds: [...source.product.categoryIds].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)),
    },
    features: sorted(source.features).map(({ id, name, summary }) => ({
      id,
      name,
      summary,
    })),
    categories: source.categories.map(category =>
      category
        ? {
            id: category.id,
            slug: category.slug,
            labelKo: category.labelKo,
            labelEn: category.labelEn,
          }
        : null
    ),
    tags: [...source.tags].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)),
    links: sorted(source.links).map(({ id, title, link, displayLink, role, isDesignatedPrimary }) => ({
      id,
      title,
      link,
      displayLink,
      role,
      isDesignatedPrimary,
    })),
    screenshots: sorted(source.screenshots).map(
      ({ id, title, imageAlt, imageUrl, platform, screenType, capturedOn, appVersion, screenLocale }) => ({
        id,
        title,
        imageAlt,
        imageUrl,
        platform,
        screenType,
        capturedOn,
        appVersion,
        screenLocale,
      })
    ),
    flows: sorted(source.flows).map(({ id, title, description, platform, steps }) => ({
      id,
      title,
      description,
      platform,
      steps: steps.map(({ caption }) => ({ caption })),
    })),
    researchSources: source.researchSources,
  });
}

function presentation(source: ProductContentSource): string {
  return JSON.stringify({
    logoUrl: source.product.logoUrl,
    features: sorted(source.features).map(({ id, emoji }) => [id, emoji]),
    links: sorted(source.links).map(({ id, iconUrl }) => [id, iconUrl]),
    flows: sorted(source.flows).map(flow => [flow.id, flow.flowType, flow.steps.map(step => step.screenshotId)]),
  });
}

/** Capture under the Product-first mutex; finish must run before the owning transaction returns. */
export async function beginProductContentWrite(
  tx: ProductSourceTransaction,
  productId: string,
  author?: Pick<typeof productContentHistory.$inferInsert, 'reason' | 'editorId'>
) {
  const before = await readProductDescriptionEvidenceSources(tx, productId);
  return async (presentationEdited = false) => {
    const after = await readProductDescriptionEvidenceSources(tx, productId);
    const contentChanged = canonical(before) !== canonical(after);
    // Publishing leaves the content revision alone, so a review of the same content stays current.
    const visibilityChanged =
      before.product.visibilityPaused !== after.product.visibilityPaused ||
      before.product.publishedAt?.getTime() !== after.product.publishedAt?.getTime();
    const presentationChanged = presentationEdited || visibilityChanged || presentation(before) !== presentation(after);
    if (!contentChanged && !presentationChanged) return;
    const [row] = await tx
      .update(products)
      .set(
        contentChanged
          ? { contentRevision: sql`${products.contentRevision} + 1`, updatedAt: new Date() }
          : {
              presentationRevision: nextProductPresentationRevision,
              ...(visibilityChanged && { updatedAt: new Date() }),
            }
      )
      .where(eq(products.id, productId))
      .returning({
        contentRevision: products.contentRevision,
        publicRevision: productPublicRevision,
        updatedAt: products.updatedAt,
      });
    if (!row) throw new Error('Product content revision write failed');
    const beforeText = productContentSnapshot(before.product);
    const afterText = productContentSnapshot(after.product);
    if (
      beforeText.name !== afterText.name ||
      beforeText.summary !== afterText.summary ||
      beforeText.description !== afterText.description
    ) {
      try {
        await tx.insert(productContentHistory).values({
          productId,
          previousRevision: before.product.contentRevision,
          revision: row.contentRevision,
          before: beforeText,
          after: afterText,
          reason: author?.reason ?? 'MANUAL',
          editorId: author?.editorId ?? null,
          changedAt: row.updatedAt ?? new Date(),
        });
      } catch {
        throw new Error('Could not record product content history');
      }
    }
    if (after.product.publishedAt && (contentChanged || visibilityChanged))
      await Container.get(ProductContentSyncRegistrarToken).register(tx, {
        before,
        after,
        contentRevision: row.contentRevision,
        publicRevision: row.publicRevision,
      });
    return row;
  };
}

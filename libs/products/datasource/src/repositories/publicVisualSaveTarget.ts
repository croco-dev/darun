import type { Drizzle } from '@darun/provider-database';
import { and, eq, exists } from 'drizzle-orm';
import { productFlows } from '../entities/ProductFlowsSchema';
import { products } from '../entities/ProductSchema';
import { productScreenshots } from '../entities/ProductScreenshotsSchema';
import { visualSaves } from '../entities/VisualPopularitySchema';
import { publicProduct } from './publicProduct';

export function publicVisualSaveTarget(db: Drizzle, kind: 'screenshot' | 'flow') {
  const target = kind === 'screenshot' ? productScreenshots : productFlows;
  const targetId = kind === 'screenshot' ? visualSaves.screenshotId : visualSaves.flowId;
  return exists(
    db
      .select({ id: target.id })
      .from(target)
      .innerJoin(products, eq(products.id, target.productId))
      .where(and(eq(target.id, targetId), publicProduct))
  );
}

import { Drizzle, DrizzleToken } from '@darun/provider-database';
import { and, eq, sql } from 'drizzle-orm';
import { Inject, Service } from 'typedi';
import { createHash, randomUUID } from 'node:crypto';
import {
  type ProductLinkCheckOutcome,
  ProductLinkCheckStatus,
  productLinkChecks,
  type ProductLinkObservation,
} from '../entities/ProductLinkCheckSchema';
import { productLinks } from '../entities/ProductLinksSchema';

export enum ProductLinkCheckState {
  Idle = 'Idle',
  InProgress = 'InProgress',
  Unconfirmed = 'Unconfirmed',
}

export type ProductLinkCheckSnapshot = {
  linkId: string;
  state: ProductLinkCheckState;
  observation: ProductLinkObservation | null;
  previousObservation: ProductLinkObservation | null;
};

const activeLease = sql<boolean>`coalesce(${productLinkChecks.leaseUntil} > clock_timestamp(), false)`;
const boundCheckStatement = sql`set local statement_timeout = '1500ms'`;

@Service()
export class PostgresqlProductLinkChecks {
  constructor(@Inject(DrizzleToken) private readonly db: Drizzle) {}

  async list(productId: string): Promise<ProductLinkCheckSnapshot[]> {
    const rows = await this.db
      .select({
        linkId: productLinks.id,
        leaseUntil: productLinkChecks.leaseUntil,
        active: activeLease,
        observation: productLinkChecks.observation,
      })
      .from(productLinks)
      .leftJoin(productLinkChecks, eq(productLinkChecks.linkId, productLinks.id))
      .where(eq(productLinks.productId, productId));
    return rows.map(row => ({
      linkId: row.linkId,
      observation: row.observation,
      previousObservation: row.observation?.previousObservation ?? null,
      state: row.active
        ? ProductLinkCheckState.InProgress
        : row.leaseUntil
          ? ProductLinkCheckState.Unconfirmed
          : ProductLinkCheckState.Idle,
    }));
  }

  async claim(productId: string, linkId: string, requestId: string) {
    return this.db.transaction(async tx => {
      await tx.execute(boundCheckStatement);
      const [link] = await tx
        .select({ url: productLinks.link })
        .from(productLinks)
        .where(and(eq(productLinks.id, linkId), eq(productLinks.productId, productId)))
        .for('update');
      if (!link) return { kind: 'missing' } as const;

      const [existing] = await tx
        .select({ requestId: productLinkChecks.requestId, active: activeLease })
        .from(productLinkChecks)
        .where(eq(productLinkChecks.linkId, linkId));
      if (existing?.active || existing?.requestId === requestId) return { kind: 'existing' } as const;

      const lease = { requestId, leaseToken: randomUUID(), leaseUntil: sql`clock_timestamp() + interval '15 seconds'` };
      await tx
        .insert(productLinkChecks)
        .values({ linkId, ...lease })
        .onConflictDoUpdate({ target: productLinkChecks.linkId, set: lease });
      return { kind: 'claimed', url: link.url, leaseToken: lease.leaseToken } as const;
    });
  }

  async complete(linkId: string, leaseToken: string, url: string, outcome: ProductLinkCheckOutcome) {
    const observation: ProductLinkObservation = {
      ...outcome,
      checkedAt: new Date().toISOString(),
      checkedUrl: url,
      checkedUrlHash: createHash('sha256').update(url).digest('hex'),
    };
    const stored = productLinkChecks.observation;
    const next =
      outcome.status === ProductLinkCheckStatus.Timeout
        ? sql`case when ${stored} is null then ${JSON.stringify(observation)}::jsonb
          else jsonb_set(${JSON.stringify(observation)}::jsonb, '{previousObservation}',
            coalesce(${stored}->'previousObservation', ${stored})) end`
        : observation;
    await this.db.transaction(async tx => {
      await tx.execute(boundCheckStatement);
      await tx
        .update(productLinkChecks)
        .set({ leaseUntil: null, observation: next })
        .where(and(eq(productLinkChecks.linkId, linkId), eq(productLinkChecks.leaseToken, leaseToken), activeLease));
    });
  }
}

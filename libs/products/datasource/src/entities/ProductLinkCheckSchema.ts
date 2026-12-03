import { jsonb, pgTable, timestamp, uuid, varchar } from 'drizzle-orm/pg-core';
import { productLinks } from './ProductLinksSchema';

export enum ProductLinkCheckStatus {
  Success = 'Success',
  Redirect = 'Redirect',
  ClientError = 'ClientError',
  ServerError = 'ServerError',
  HeadRejected = 'HeadRejected',
  Unsupported = 'Unsupported',
  DnsNotPublic = 'DnsNotPublic',
  DnsError = 'DnsError',
  Timeout = 'Timeout',
  TlsError = 'TlsError',
  HeadersTooLarge = 'HeadersTooLarge',
  NetworkError = 'NetworkError',
}

export type ProductLinkCheckOutcome = {
  status: ProductLinkCheckStatus;
  httpStatus?: number;
  redirectHost?: string;
};

export type ProductLinkObservation = ProductLinkCheckOutcome & {
  checkedUrl: string;
  checkedUrlHash: string;
  checkedAt: string;
};

export const productLinkChecks = pgTable('product_link_checks', {
  linkId: varchar('link_id', { length: 26 })
    .primaryKey()
    .references(() => productLinks.id, { onDelete: 'cascade' }),
  requestId: uuid('request_id').notNull(),
  leaseToken: uuid('lease_token').notNull(),
  leaseUntil: timestamp('lease_until', { withTimezone: true }),
  observation: jsonb('observation').$type<ProductLinkObservation & { previousObservation?: ProductLinkObservation }>(),
});

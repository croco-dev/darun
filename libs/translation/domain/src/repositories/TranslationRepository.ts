import { Token } from 'typedi';
import type { ProductTranslationOverride } from '../services/productTranslationReview';

export interface TranslationRow {
  id: string;
  entityType: string;
  entityId: string;
  locale: string;
  field: string;
  value: string;
  sourceHash?: string | null;
  model?: string | null;
  promptVersion?: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface UpsertTranslationParams {
  entityType: string;
  entityId: string;
  locale: string;
  field: string;
  value: string;
  sourceHash: string;
  model: string;
  promptVersion: string;
}

export interface TranslationRepository {
  findOne(params: {
    entityType: string;
    entityId: string;
    locale: string;
    field: string;
  }): Promise<TranslationRow | null>;
  findMany(params: {
    entityType: string;
    locale: string;
    entities: Array<{
      entityId: string;
      field: string;
    }>;
  }): Promise<TranslationRow[]>;
  findProductOverrides(entities: Array<{ entityId: string; field: string }>): Promise<ProductTranslationOverride[]>;
  upsert(params: UpsertTranslationParams): Promise<TranslationRow>;
  upsertMany(rows: UpsertTranslationParams[]): Promise<TranslationRow[]>;
  findByEntity(params: { entityType: string; entityId: string; locale: string }): Promise<TranslationRow[]>;
}

export const TranslationRepositoryToken = new Token<TranslationRepository>('TranslationRepository');

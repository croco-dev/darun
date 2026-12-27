import { createDomainError } from '@darun/utils-error';
import { Inject, Service } from 'typedi';
import { ProductFeature } from '../entities/ProductFeature';
import {
  assertProductFeatureTextLengths,
  ProductFeatureErrorCode,
  productFeatureChanged,
  productFeatureNotFound,
} from '../errors/productFeatureError';
import type { ProductFeatureRepository } from '../repositories/ProductFeatureRepository';
import { ProductFeatureRepositoryToken } from '../repositories/ProductFeatureRepository';

@Service()
export class UpdateProductFeature {
  constructor(
    @Inject(ProductFeatureRepositoryToken)
    private readonly productFeatureRepository: ProductFeatureRepository
  ) {}

  async execute({
    featureId,
    name,
    summary,
    emoji,
    expectedRevision,
    productId,
  }: {
    featureId: string;
    name?: string;
    summary?: string | null;
    emoji?: string;
    expectedRevision?: number | null;
    productId?: string | null;
  }): Promise<ProductFeature> {
    assertProductFeatureTextLengths({ name, summary, emoji });
    return this.productFeatureRepository.updateById(featureId, feature => {
      if (productId != null && feature.productId !== productId) throw productFeatureNotFound();
      const guardedEdit = expectedRevision != null && productId != null;
      const legacyEdit = expectedRevision == null && productId == null && feature.lastArchiveRevision === null;
      if (
        feature.archivedAt ||
        (!guardedEdit && !legacyEdit) ||
        (guardedEdit && feature.revision !== expectedRevision)
      ) {
        throw productFeatureChanged();
      }
      feature.update({
        name,
        summary,
        emoji,
      });

      return feature;
    });
  }

  setArchived({
    featureId,
    productId,
    archived,
    expectedRevision,
    note,
  }: {
    featureId: string;
    productId: string;
    archived: boolean;
    expectedRevision: number;
    note?: string | null;
  }): Promise<ProductFeature> {
    const archiveNote = archived ? note?.trim() || null : null;
    if (archiveNote && Array.from(archiveNote).length > 500) {
      throw createDomainError(ProductFeatureErrorCode.InvalidArchiveNote, '보관 메모는 500자 이내로 입력해 주세요.');
    }
    return this.productFeatureRepository.updateById(featureId, feature => {
      if (feature.productId !== productId) throw productFeatureNotFound();
      if (Boolean(feature.archivedAt) === archived) {
        const isTransitionReplay =
          feature.revision === expectedRevision + 1 &&
          feature.lastArchiveRevision === (archived ? feature.revision : expectedRevision) &&
          feature.archiveNote === archiveNote;
        if (feature.revision === expectedRevision || isTransitionReplay) return feature;
        throw productFeatureChanged();
      }
      if (feature.revision !== expectedRevision) throw productFeatureChanged();
      feature.archivedAt = archived ? new Date() : null;
      if (archived) feature.lastArchiveRevision = feature.revision + 1;
      feature.archiveNote = archiveNote;
      return feature;
    });
  }
}

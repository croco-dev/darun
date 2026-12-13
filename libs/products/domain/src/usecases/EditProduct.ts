import { Inject, Service } from 'typedi';
import { Product } from '../entities/Product';
import { productDescriptionEditConflict } from '../errors/productDescriptionError';
import { productContentDraftRequired, productInvalidArgs } from '../errors/productError';
import {
  splitProductUsageConditions,
  USAGE_CONDITIONS_HTML_END,
  USAGE_CONDITIONS_HTML_START,
} from '../info/ProductDescriptionConditions';
import { getProductInfoLengthError } from '../info/ProductInfo';
import { getProductPreviousNamesError, normalizeProductPreviousNames } from '../info/ProductPreviousNames';
import type { ProductRepository } from '../repositories/ProductRepository';
import { ProductRepositoryToken } from '../repositories/ProductRepository';
import { computeSha256 } from '../services/ProductDescriptionEvidenceProjector';

@Service()
export class EditProduct {
  constructor(
    @Inject(ProductRepositoryToken)
    private readonly productRepository: ProductRepository
  ) {}

  async execute({
    id,
    name,
    summary,
    description,
    expectedDescriptionHash,
    logoUrl,
    previousNames,
    editorId,
    requireDraftForPublishedContent = false,
  }: {
    id: string;
    name?: string;
    summary?: string;
    description?: string | null;
    expectedDescriptionHash?: string | null;
    logoUrl?: string;
    previousNames?: string[] | null;
    editorId?: string;
    requireDraftForPublishedContent?: boolean;
  }): Promise<Product> {
    const lengthError = getProductInfoLengthError('name', name) ?? getProductInfoLengthError('summary', summary);
    if (lengthError) throw productInvalidArgs(lengthError);
    const previousNamesValue = previousNames ?? undefined;
    const previousNamesError =
      previousNamesValue === undefined ? null : getProductPreviousNamesError(previousNamesValue);
    if (previousNamesError) throw productInvalidArgs(previousNamesError);
    const normalizedPreviousNames =
      previousNamesValue === undefined ? undefined : normalizeProductPreviousNames(previousNamesValue);

    return this.productRepository.updateById(
      id,
      product => {
        if (
          requireDraftForPublishedContent &&
          product.publishedAt &&
          ((name !== undefined && name !== product.name) ||
            (summary !== undefined && summary !== product.summary) ||
            (description !== undefined && description !== (product.description ?? null)))
        ) {
          throw productContentDraftRequired();
        }
        if (description !== undefined && expectedDescriptionHash !== undefined) {
          const currentHash = product.description == null ? null : computeSha256(product.description);
          if (currentHash !== expectedDescriptionHash) throw productDescriptionEditConflict();
        }
        if (normalizedPreviousNames !== undefined) {
          const error = getProductPreviousNamesError(normalizedPreviousNames, name ?? product.name);
          if (error) throw productInvalidArgs(error);
        }

        let nextDescription = description;
        if (description !== undefined) {
          const { block } = splitProductUsageConditions(product.description ?? '');
          const body = block && description?.endsWith(block) ? description.slice(0, -block.length) : description;
          if (body?.includes(USAGE_CONDITIONS_HTML_START.trim()) || body?.includes(USAGE_CONDITIONS_HTML_END.trim())) {
            throw productInvalidArgs('사용 조건은 전용 편집 화면에서 수정해 주세요.');
          }
          nextDescription = block ? (body ?? '') + block : body;
        }

        product.update({
          name,
          summary,
          description: nextDescription,
          previousNames: normalizedPreviousNames,
          logoUrl,
        });

        return product;
      },
      editorId
    );
  }
}

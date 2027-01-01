import { Inject, Service } from 'typedi';
import { ProductError } from '../errors/productError';
import type { ProductDescriptionOmissions } from '../info/ProductDescriptionOmissions';
import type { ProductDescriptionDocument } from '../services/ProductDescriptionDocument';
import {
  type IProductDescriptionEvidenceAssembler,
  ProductDescriptionEvidenceAssemblerToken,
} from '../services/ProductDescriptionEvidenceAssembler';
import type {
  ProductDescriptionEvidenceHashVersion,
  ProductDescriptionReviewSnapshot,
  ProductDescriptionEvidenceSelection,
} from '../services/ProductDescriptionEvidenceProjector';
import {
  type ProductDescriptionGenerator,
  ProductDescriptionGeneratorToken,
} from '../services/ProductDescriptionGenerator';
import { renderProductUsageConditions, type ProductUsageConditionsSnapshot } from '../services/ProductUsageConditions';

export type GenerateProductDescriptionCandidateResult = {
  candidateDocument: ProductDescriptionDocument;
  candidateHtml: string;
  usageConditions?: ProductUsageConditionsSnapshot | null;
  reviewSnapshot: ProductDescriptionReviewSnapshot;
  evidenceHashVersion: ProductDescriptionEvidenceHashVersion;
  evidenceHash: string;
  baseDescriptionHash: string;
  writerModel: string;
  reviewerModel: string;
  writerPromptVersion: string;
  reviewerPromptVersion: string;
  rendererVersion: string;
  omissions: ProductDescriptionOmissions;
};

@Service()
export class GenerateProductDescriptionCandidate {
  constructor(
    @Inject(ProductDescriptionEvidenceAssemblerToken)
    private readonly evidenceAssembler: IProductDescriptionEvidenceAssembler,
    @Inject(ProductDescriptionGeneratorToken)
    private readonly productDescriptionGenerator: ProductDescriptionGenerator
  ) {}

  async prepare(productId: string) {
    return this.evidenceAssembler.prepare(productId);
  }

  async execute({
    productId,
    evidenceSelection,
    signal,
    deadline,
  }: {
    productId: string;
    evidenceSelection?: ProductDescriptionEvidenceSelection;
    signal?: AbortSignal;
    deadline?: Date;
  }): Promise<GenerateProductDescriptionCandidateResult> {
    const startSnapshot = await this.evidenceAssembler.assemble(productId, evidenceSelection);

    const generationResult = await this.productDescriptionGenerator.generate(
      startSnapshot.evidence,
      signal || deadline ? { signal, deadline } : undefined
    );

    const currentSnapshot = await this.evidenceAssembler
      .assemble(productId, evidenceSelection)
      .catch((error: unknown) => {
        if (
          evidenceSelection != null &&
          error instanceof Error &&
          'code' in error &&
          error.code === ProductError.InvalidArgs
        ) {
          throw new Error('stale: 선택한 소개 근거가 생성 도중 변경되었습니다.');
        }
        throw error;
      });
    if (
      currentSnapshot.evidenceHashVersion !== startSnapshot.evidenceHashVersion ||
      currentSnapshot.evidenceHash !== startSnapshot.evidenceHash ||
      currentSnapshot.baseDescriptionHash !== startSnapshot.baseDescriptionHash ||
      currentSnapshot.usageConditions?.revision !== startSnapshot.usageConditions?.revision
    ) {
      throw new Error('stale: 제품 정보가 생성 도중 변경되었습니다.');
    }

    return {
      candidateDocument: generationResult.document,
      candidateHtml: generationResult.candidateHtml + renderProductUsageConditions(startSnapshot.usageConditions),
      usageConditions: startSnapshot.usageConditions,
      reviewSnapshot: {
        version: 1,
        baseDescriptionHtml: startSnapshot.baseDescriptionHtml,
        evidence: startSnapshot.evidence,
      },
      evidenceHashVersion: startSnapshot.evidenceHashVersion,
      evidenceHash: startSnapshot.evidenceHash,
      baseDescriptionHash: startSnapshot.baseDescriptionHash,
      writerModel: generationResult.writerModel,
      reviewerModel: generationResult.reviewerModel,
      writerPromptVersion: generationResult.writerPromptVersion,
      reviewerPromptVersion: generationResult.reviewerPromptVersion,
      rendererVersion: generationResult.rendererVersion,
      omissions: generationResult.omissions,
    };
  }
}

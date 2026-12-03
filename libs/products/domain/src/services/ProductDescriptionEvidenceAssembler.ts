import { Token } from 'typedi';
import type {
  AssembledProductDescriptionEvidence,
  ProductDescriptionEvidenceGroup,
  ProductDescriptionEvidenceSelection,
} from './ProductDescriptionEvidenceProjector';

/** Fresh evidence snapshot port; the PostgreSQL adapter owns transactional reads. */
export interface IProductDescriptionEvidenceAssembler {
  assemble(
    productId: string,
    selection?: ProductDescriptionEvidenceSelection
  ): Promise<AssembledProductDescriptionEvidence>;
  prepare(productId: string): Promise<ProductDescriptionEvidenceGroup[]>;
}

export const ProductDescriptionEvidenceAssemblerToken = new Token<IProductDescriptionEvidenceAssembler>(
  'ProductDescriptionEvidenceAssembler'
);

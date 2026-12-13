import { Inject, Service } from 'typedi';
import { magazineInvalidArgs } from '../errors/magazineError';
import type { MagazineRepository } from '../repositories/MagazineRepository';
import { MagazineRepositoryToken } from '../repositories/MagazineRepository';
import {
  validatePublishedMagazinePage,
  type PublishedMagazineCursor,
  type PublishedMagazinePage,
} from '../repositories/PublishedMagazinePage';

@Service()
export class GetPublishedMagazineList {
  constructor(
    @Inject(MagazineRepositoryToken)
    private readonly magazineRepository: MagazineRepository
  ) {}

  async execute({
    first = 24,
    after,
    featuredProductId,
    authorId,
    changedOnly,
  }: {
    first?: number;
    after?: PublishedMagazineCursor;
    featuredProductId?: string;
    authorId?: string;
    changedOnly?: boolean;
  } = {}): Promise<PublishedMagazinePage> {
    validatePublishedMagazinePage(first, after);
    if (authorId !== undefined && (!authorId.trim() || authorId.length > 50)) throw magazineInvalidArgs();
    return this.magazineRepository.findPublishedPage(first, after, featuredProductId, authorId, changedOnly);
  }
}

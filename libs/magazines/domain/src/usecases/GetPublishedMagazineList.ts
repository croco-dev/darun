import { Inject, Service } from 'typedi';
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
  }: {
    first?: number;
    after?: PublishedMagazineCursor;
    featuredProductId?: string;
  } = {}): Promise<PublishedMagazinePage> {
    validatePublishedMagazinePage(first, after);
    return this.magazineRepository.findPublishedPage(first, after, featuredProductId);
  }
}

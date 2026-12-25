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

  async searchTitles(query: string) {
    const titleQuery = query.normalize('NFC').trim();
    if (!titleQuery || titleQuery.length > 100) throw magazineInvalidArgs();
    const page = await this.magazineRepository.findPublishedPage(3, undefined, undefined, undefined, false, titleQuery);
    return page.items.map(item => item.magazine);
  }

  async execute({
    first = 24,
    after,
    featuredProductId,
    authorId,
    changedOnly,
    usageOnly,
  }: {
    first?: number;
    after?: PublishedMagazineCursor;
    featuredProductId?: string;
    authorId?: string;
    changedOnly?: boolean;
    usageOnly?: boolean;
  } = {}): Promise<PublishedMagazinePage> {
    validatePublishedMagazinePage(first, after);
    if (authorId !== undefined && (!authorId.trim() || authorId.length > 50)) throw magazineInvalidArgs();
    return this.magazineRepository.findPublishedPage(
      first,
      after,
      featuredProductId,
      authorId,
      changedOnly,
      undefined,
      usageOnly
    );
  }
}

import { Inject, Service } from 'typedi';
import { magazineInvalidArgs } from '../errors/magazineError';
import type { MagazineRepository } from '../repositories/MagazineRepository';
import { MagazineRepositoryToken } from '../repositories/MagazineRepository';

@Service()
export class GetPublishedMagazine {
  constructor(
    @Inject(MagazineRepositoryToken)
    private readonly magazineRepository: MagazineRepository
  ) {}

  reading(slug: string) {
    return this.magazineRepository.findPublishedReading(slug);
  }

  citations(ids: readonly string[]) {
    return this.magazineRepository.findCitations(ids);
  }

  prerequisites(ids: readonly string[]) {
    return this.magazineRepository.findPrerequisites(ids);
  }
  contents(ids: readonly string[]) {
    return this.magazineRepository.findPublishedContentsByIds(ids);
  }

  async execute({ id, slug }: { id?: string; slug?: string }) {
    if (slug) {
      return this.magazineRepository.findPublishedOneBySlug(slug);
    }

    if (!id) {
      throw magazineInvalidArgs('id or slug is required to get a magazine.');
    }
    return this.magazineRepository.findPublishedOneById(id);
  }
}

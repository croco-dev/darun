import { Inject, Service } from 'typedi';
import type { AdminMagazinePageQuery, MagazineRepository } from '../repositories/MagazineRepository';
import { MagazineRepositoryToken } from '../repositories/MagazineRepository';

@Service()
export class GetAdminMagazinePage {
  constructor(
    @Inject(MagazineRepositoryToken)
    private readonly magazineRepository: MagazineRepository
  ) {}

  execute(query: AdminMagazinePageQuery) {
    return this.magazineRepository.findAdminPage(query);
  }
}

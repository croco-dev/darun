import { Inject, Service } from 'typedi';
import type { AdminCompanyPageQuery, CompanyRepository } from '../repositories/CompanyRepository';
import { CompanyRepositoryToken } from '../repositories/CompanyRepository';

@Service()
export class GetAdminCompanyPage {
  constructor(
    @Inject(CompanyRepositoryToken)
    private readonly companyRepository: CompanyRepository
  ) {}

  execute(query: AdminCompanyPageQuery) {
    return this.companyRepository.findAdminPage(query);
  }
}

import { Token } from 'typedi';
import { Company } from '../entities/Company';

export type AdminCompanyPosition = { readonly at: string; readonly id: string };
export type AdminCompanyPageQuery = {
  readonly first: number;
  readonly after?: AdminCompanyPosition;
  readonly query?: string;
};
export type AdminCompanyPage = {
  readonly items: readonly { readonly node: Company; readonly position: AdminCompanyPosition }[];
  readonly hasNextPage: boolean;
  readonly totalCount: number;
};

export interface CompanyRepository {
  findById(id: string): Promise<Company | null>;
  findAllWithPagination(page: number, limit: number): Promise<{ data: Company[]; total: number }>;
  findAdminPage(query: AdminCompanyPageQuery): Promise<AdminCompanyPage>;
  findByName(name: string, first?: number | null): Promise<Company[]>;
  insert(values: Company): Promise<Company | null>;
}

export const CompanyRepositoryToken = new Token<CompanyRepository>('CompanyRepository');

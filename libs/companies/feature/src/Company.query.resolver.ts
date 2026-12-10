import { GetAdminCompanyPage, GetAllCompanies, SearchCompany } from '@darun/companies-domain';
import {
  adminListPageSize,
  adminListQuery,
  adminListScope,
  AuthRole,
  createAdminListConnection,
  decodeAdminListCursor,
} from '@darun/utils-apollo-server';
import { Arg, Authorized, Int, Query, Resolver } from 'type-graphql';
import { Inject, Service } from 'typedi';
import { Company } from './graphs/Company';
import { CompanyConnection } from './graphs/CompanyConnection';
import { CompanyPagination } from './graphs/CompanyPagination';

@Resolver(() => Company)
@Service()
export class CompanyQueryResolver {
  constructor(
    private readonly getAllCompanies: GetAllCompanies,
    private readonly searchCompany: SearchCompany
  ) {}

  @Inject(() => GetAdminCompanyPage)
  private readonly getAdminCompanyPageUseCase!: GetAdminCompanyPage;

  @Authorized([AuthRole.Admin])
  @Query(() => CompanyConnection, {
    description:
      '관리자 기업 목록. 최근 등록순이며 다른 기업에 병합된 기업도 포함합니다. `totalCount`는 검색어를 적용한 전체 건수이고, 앞으로만 넘기는 목록이라 `hasPreviousPage`는 항상 false입니다. cursor는 같은 검색어에서만 쓸 수 있습니다.',
  })
  public async adminCompanies(
    @Arg('first', () => Int, { nullable: true, description: '한 번에 가져올 개수. 기본 50, 최대 100.' })
    first?: number,
    @Arg('after', () => String, { nullable: true, description: '이전 응답의 `pageInfo.endCursor`.' })
    after?: string,
    @Arg('query', () => String, {
      nullable: true,
      description: '기업 이름 부분 일치 검색어. 앞뒤 공백을 지우고, 비어 있으면 검색하지 않습니다. 최대 100자.',
    })
    query?: string
  ): Promise<CompanyConnection> {
    const filters = { query: adminListQuery(query) };
    const scope = adminListScope('adminCompanies', filters);
    const page = await this.getAdminCompanyPageUseCase.execute({
      ...filters,
      first: adminListPageSize(first),
      after: decodeAdminListCursor(scope, after),
    });
    return createAdminListConnection(scope, page);
  }

  @Authorized([AuthRole.Admin])
  @Query(() => CompanyPagination)
  public async allCompanies(@Arg('page', () => Int) page: number): Promise<CompanyPagination> {
    const limit = 50;
    const { data, total } = await this.getAllCompanies.execute({ page, limit });

    return {
      totalCount: total,
      totalPages: Math.ceil(total / limit),
      companies: data,
    };
  }

  @Authorized([AuthRole.Admin])
  @Query(() => [Company])
  public async searchCompanies(
    @Arg('query', () => String) query: string,
    @Arg('first', () => Int, { nullable: true }) first?: number | null
  ): Promise<Company[]> {
    return this.searchCompany.execute({ query, first });
  }
}

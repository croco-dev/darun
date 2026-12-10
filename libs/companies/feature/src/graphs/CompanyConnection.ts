import { PageInfo } from '@darun/utils-apollo-server';
import { Field, Int, ObjectType } from 'type-graphql';
import { Company } from './Company';

@ObjectType('CompanyEdge')
export class CompanyEdge {
  @Field(() => String)
  cursor: string;

  @Field(() => Company)
  node: Company;
}

@ObjectType('CompanyConnection')
export class CompanyConnection {
  @Field(() => Int, { description: '검색어를 적용한 전체 기업 수.' })
  totalCount: number;

  @Field(() => PageInfo)
  pageInfo: PageInfo;

  @Field(() => [CompanyEdge])
  edges: CompanyEdge[];
}

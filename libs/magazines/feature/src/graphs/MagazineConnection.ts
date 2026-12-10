import { PageInfo } from '@darun/utils-apollo-server';
import { Field, Int, ObjectType, registerEnumType } from 'type-graphql';
import { Magazine } from './Magazine';

export enum AdminMagazineStatusGraph {
  DRAFT = 'DRAFT',
  PUBLISHED = 'PUBLISHED',
}

registerEnumType(AdminMagazineStatusGraph, {
  name: 'AdminMagazineStatus',
  description: '관리자 매거진 목록의 발행 상태 필터.',
  valuesConfig: {
    DRAFT: { description: '한 번도 발행하지 않은 매거진.' },
    PUBLISHED: { description: '발행한 매거진. 발행 뒤 저장한 수정분이 있어도 포함합니다.' },
  },
});

@ObjectType('MagazineEdge')
export class MagazineEdge {
  @Field(() => String)
  cursor: string;

  @Field(() => Magazine)
  node: Magazine;
}

@ObjectType('MagazineConnection')
export class MagazineConnection {
  @Field(() => Int, { description: '검색어와 상태 필터를 적용한 전체 매거진 수.' })
  totalCount: number;

  @Field(() => PageInfo)
  pageInfo: PageInfo;

  @Field(() => [MagazineEdge])
  edges: MagazineEdge[];
}

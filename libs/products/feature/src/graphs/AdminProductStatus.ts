import { registerEnumType } from 'type-graphql';

export enum AdminProductStatusGraph {
  DRAFT = 'DRAFT',
  PUBLISHED = 'PUBLISHED',
  PAUSED = 'PAUSED',
}

registerEnumType(AdminProductStatusGraph, {
  name: 'AdminProductStatus',
  description: '관리자 서비스 목록의 공개 상태 필터.',
  valuesConfig: {
    DRAFT: { description: '아직 발행하지 않은 서비스.' },
    PUBLISHED: { description: '발행했고 공개를 중지하지 않아 방문자에게 보이는 서비스.' },
    PAUSED: { description: '발행했지만 공개를 중지해 방문자에게 보이지 않는 서비스.' },
  },
});

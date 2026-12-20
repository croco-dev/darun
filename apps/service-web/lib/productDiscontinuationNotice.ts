import { gql } from '@apollo/client';
import type { ProductDiscontinuationNoticeOnDetailQuery } from '@darun/provider-graphql';

gql`
  query ProductDiscontinuationNoticeOnDetail($slug: String!) {
    productDiscontinuationNotice(slug: $slug) {
      name
      endedOn
      officialUrl
      successor {
        slug
        name
      }
      alternatives {
        slug
        name
      }
    }
  }
`;

export type DiscontinuationNotice = NonNullable<
  ProductDiscontinuationNoticeOnDetailQuery['productDiscontinuationNotice']
>;

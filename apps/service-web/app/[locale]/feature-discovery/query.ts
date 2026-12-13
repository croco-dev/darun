import { graphql } from '../../../../../libs/__generated__/gql';

export const publicFeatureCriteria = graphql(`
  query FeatureCriteriaOnDiscovery {
    publicFeatureCriteria {
      id
      labelKo
      labelEn
      definitionKo
      definitionEn
    }
  }
`);

export const productsByFeatureCriterion = graphql(`
  query ProductsByFeatureOnDiscovery($criterionId: ID!, $first: Int!, $after: ID, $locale: String!) {
    productsByFeatureCriterion(criterionId: $criterionId, first: $first, after: $after, locale: $locale) {
      products {
        id
        name
        slug
        features {
          id
          name
          summary
        }
      }
      nextAfter
    }
  }
`);

export const featureDiscoveryPageSize = 24;

export const freeExportQuery = graphql(`
  query FreeExportOnDiscovery($after: ID) {
    productsWithFreeExport(after: $after) {
      products {
        id
        name
        slug
        sourceUrl
        checkedOn
      }
      nextAfter
    }
  }
`);

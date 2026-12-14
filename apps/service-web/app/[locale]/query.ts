import { graphql } from '../../../../libs/__generated__/gql';

// Each count comes from the query its destination page uses, so a hidden entry always matches an empty destination.
export const homeDiscoveryDestinations = graphql(`
  query HomeDiscoveryDestinations($locale: String!) {
    publicFeatureCriteria {
      id
    }
    documentation: productActionLinks(role: documentation, first: 1, locale: $locale) {
      links {
        id
      }
    }
    download: productActionLinks(role: download, first: 1, locale: $locale) {
      links {
        id
      }
    }
    roadmapExamples: publicWorkExamples(kind: ROADMAP) {
      id
    }
    guideExamples: publicWorkExamples(kind: CONTRIBUTION_GUIDE) {
      id
    }
  }
`);

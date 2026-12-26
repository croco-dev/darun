import { gql } from '@apollo/client';

gql`
  query VisualAppSuggestionsOnAppExplorer($query: String!, $first: Int!) {
    visualAppSuggestions(query: $query, first: $first) {
      id
      name
      slug
      logoUrl
    }
  }
`;

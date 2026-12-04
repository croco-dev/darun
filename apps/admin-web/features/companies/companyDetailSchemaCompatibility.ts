import { gql, Observable } from '@apollo/client';
import { ErrorLink } from '@apollo/client/link/error';
import { addTypenameToDocument } from '@apollo/client/utilities';
import { AdminCompanyDetailWithoutVisibilityDocument } from '@darun/provider-graphql';
import { getMissingGraphQLFields } from '@darun/utils-apollo-client/client';

gql`
  query AdminCompanyDetailWithoutVisibility($id: ID!) {
    adminCompanyDetail(id: $id) {
      company {
        id
        name
        type
        address
        startAt
      }
      version
      linkedProductRevision
      linkedProducts {
        id
        slug
        name
        publishedAt
      }
      corrections {
        ...CompanyCorrectionFields
      }
    }
  }
`;

const legacyCompanyDetail = addTypenameToDocument(AdminCompanyDetailWithoutVisibilityDocument);
const visibilityFields = new Set(['visibilityPaused']);

export const companyDetailSchemaCompatibility = new ErrorLink(({ error, operation, forward }) => {
  if (
    operation.operationName !== 'AdminCompanyDetailOnCompanyDetail' ||
    !getMissingGraphQLFields(error, 'AdminCompanyLinkedProduct', visibilityFields)
  ) {
    return;
  }

  const legacyOperation = {
    ...operation,
    client: operation.client,
    getContext: operation.getContext,
    setContext: operation.setContext,
    query: legacyCompanyDetail,
    operationName: 'AdminCompanyDetailWithoutVisibility',
  };

  return new Observable(observer => {
    const subscription = forward(legacyOperation).subscribe({
      next: result => {
        const detail = result.data?.['adminCompanyDetail'];
        if (!Array.isArray(detail?.linkedProducts)) {
          observer.next(result);
          return;
        }
        const linkedProducts = detail.linkedProducts.map((product: object) => ({ ...product, visibilityPaused: null }));
        observer.next({ ...result, data: { ...result.data, adminCompanyDetail: { ...detail, linkedProducts } } });
      },
      error: failure => observer.error(failure),
      complete: () => observer.complete(),
    });
    return () => subscription.unsubscribe();
  });
});

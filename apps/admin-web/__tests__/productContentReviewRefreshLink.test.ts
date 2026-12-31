import { ApolloClient, ApolloLink, InMemoryCache, Observable, gql } from '@apollo/client';
import {
  AdminProductContentReviewDetailDocument,
  AdminProductVisibilityDocument,
  AdminProductVisibilityFieldsFragmentDoc,
  ProductContentSyncStatusOnIndexProductButtonDocument,
  useFragment as readFragment,
} from '@darun/provider-graphql';
import { expect, it, vi } from 'vitest';
import { productContentReviewRefreshLink } from '../features/products/productContentReviewRefreshLink';

const edit = gql`
  mutation ReviewFixtureEdit {
    saved: updateProductFeature(id: "feature", input: { name: "changed" }) {
      __typename
    }
  }
`;
const archive = gql`
  mutation ReviewFixtureArchive {
    saved: setProductFeatureArchived(
      input: { featureId: "feature", productId: "product", archived: true, expectedRevision: 0 }
    ) {
      __typename
    }
  }
`;
const applyFeatureResearch = gql`
  mutation ReviewFixtureApplyFeatureResearch {
    saved: applyProductFeatureResearch(
      input: { productId: "product", jobId: "research", expectedRevision: "1", selections: [{ proposal: 0 }] }
    ) {
      __typename
    }
  }
`;
const unrelated = gql`
  mutation ReviewFixtureUnrelated {
    signImageUpload(input: { folder: "fixture", displayName: "fixture" }) {
      __typename
    }
  }
`;
const replaceScreenshot = gql`
  mutation ReviewFixtureReplaceScreenshot {
    saved: replaceProductScreenshotImage(
      input: {
        id: "screenshot"
        productId: "product"
        imageUrl: "https://fixture.invalid/replacement.png"
        imageAlt: "Replacement"
        expectedImageRevision: 1
      }
    ) {
      __typename
    }
  }
`;

const restoreContent = gql`
  mutation ReviewFixtureRestoreContent {
    saved: restoreAdminProductContent(
      input: { productId: "product", expectedRevision: "1", sourceRevision: "1", restoreBefore: true }
    ) {
      __typename
    }
  }
`;

const publishDraft = gql`
  mutation ReviewFixturePublishDraft {
    saved: publishAdminProductContentDraft(
      input: { productId: "product", expectedRevision: "1", expectedDraftVersion: "draft" }
    ) {
      __typename
    }
  }
`;

it.each([edit, archive, replaceScreenshot, restoreContent, publishDraft, applyFeatureResearch])(
  '원문 변경 성공 뒤 열린 검토의 상태를 다시 읽고 실패 또는 무관한 작업에서는 재조회하지 않는다 (%#)',
  async mutation => {
    let revision = '1';
    let success = false;
    const reads = vi.fn();
    const client = new ApolloClient({
      cache: new InMemoryCache(),
      link: ApolloLink.from([
        productContentReviewRefreshLink,
        new ApolloLink(
          operation =>
            new Observable(observer => {
              if (operation.operationType === 'query') {
                reads();
                observer.next({
                  data: {
                    adminProductContentReview: {
                      id: 'product',
                      revision,
                      status: revision === '1' ? 'CURRENT' : 'CHANGED',
                      due: false,
                      name: '서비스',
                      summary: '',
                      description: null,
                      features: [],
                    },
                  },
                });
              } else if (operation.operationName === 'ReviewFixtureUnrelated') {
                observer.next({ data: { signImageUpload: { __typename: 'SignImageUploadPayload' } } });
              } else if (success) {
                revision = '2';
                observer.next({ data: { saved: { __typename: 'UpdateProductFeaturePayload' } } });
              } else {
                observer.next({ errors: [{ message: 'Unable to update product feature' }] });
              }
              observer.complete();
            })
        ),
      ]),
    });
    const visible = vi.fn();
    const query = client
      .watchQuery({
        query: AdminProductContentReviewDetailDocument,
        variables: { slug: 'fixture' },
        fetchPolicy: 'no-cache',
      })
      .subscribe(result => {
        if (result.data) visible(result.data.adminProductContentReview?.status);
      });
    try {
      await vi.waitFor(() => expect(visible).toHaveBeenLastCalledWith('CURRENT'));
      await expect(client.mutate({ mutation })).rejects.toThrow('Unable to update product feature');
      await client.mutate({ mutation: unrelated });
      expect(reads).toHaveBeenCalledTimes(1);

      success = true;
      await client.mutate({ mutation });
      await vi.waitFor(() => expect(visible).toHaveBeenLastCalledWith('CHANGED'));
      expect(reads).toHaveBeenCalledTimes(2);
    } finally {
      query.unsubscribe();
      client.stop();
    }
  }
);

it('발행, 검색 재시도, 기능 이미지와 갤러리 변경 결과를 열린 공개 상태 화면에서 다시 읽는다', async () => {
  const publishedAt = '2025-01-01T00:00:00.000Z';
  const states = [
    { publishedAt: null, canChange: false, searchStatus: null },
    { publishedAt, canChange: true, searchStatus: 'failed' },
    { publishedAt, canChange: true, searchStatus: 'pending' },
    { publishedAt, canChange: true, searchStatus: 'completed' },
    { publishedAt, canChange: true, searchStatus: 'pending' },
    { publishedAt, canChange: true, searchStatus: 'pending' },
    { publishedAt, canChange: true, searchStatus: 'pending' },
  ];
  let revision = 0;
  const client = new ApolloClient({
    cache: new InMemoryCache(),
    link: ApolloLink.from([
      productContentReviewRefreshLink,
      new ApolloLink(
        operation =>
          new Observable(observer => {
            if (operation.operationType === 'query') {
              observer.next({
                data: {
                  adminProductVisibility: {
                    __typename: 'AdminProductVisibility',
                    productId: 'product',
                    revision: String(revision),
                    paused: false,
                    pauseReason: null,
                    ...states[revision],
                  },
                },
              });
            } else {
              revision += 1;
              observer.next({ data: { saved: { __typename: 'FixtureMutationResult' } } });
            }
            observer.complete();
          })
      ),
    ]),
  });
  const visible = vi.fn();
  const subscription = client
    .watchQuery({ query: AdminProductVisibilityDocument, variables: { slug: 'fixture' }, fetchPolicy: 'no-cache' })
    .subscribe(result => {
      if (result.dataState !== 'complete') return;
      const data = readFragment(AdminProductVisibilityFieldsFragmentDoc, result.data?.adminProductVisibility);
      if (data) visible(data.canChange, data.searchStatus, data.revision);
    });
  try {
    await vi.waitFor(() => expect(visible).toHaveBeenLastCalledWith(false, null, '0'));
    await client.mutate({
      mutation: gql`
        mutation FixturePublish {
          saved: publishProduct(input: { slug: "fixture" }) {
            __typename
          }
        }
      `,
    });
    await vi.waitFor(() => expect(visible).toHaveBeenLastCalledWith(true, 'failed', '1'));
    await client.mutate({
      mutation: gql`
        mutation FixtureRetry {
          saved: retryProductContentSync(slug: "fixture") {
            __typename
          }
        }
      `,
    });
    await vi.waitFor(() => expect(visible).toHaveBeenLastCalledWith(true, 'pending', '2'));
    await client.mutate({
      mutation: gql`
        mutation FixtureAttach {
          saved: replaceFeatureScreenshotReferences(featureId: "fixture-feature", screenshotIds: ["fixture-screen"])
        }
      `,
    });
    await vi.waitFor(() => expect(visible).toHaveBeenLastCalledWith(true, 'completed', '3'));
    await client.mutate({ mutation: archive });
    await vi.waitFor(() => expect(visible).toHaveBeenLastCalledWith(true, 'pending', '4'));
    await client.mutate({
      mutation: gql`
        mutation FixtureReorder {
          saved: reorderProductScreenshots(
            productId: "product"
            orderedIds: ["b", "a"]
            expectedOrderIds: ["a", "b"]
            expectedCoverId: "a"
          )
        }
      `,
    });
    await vi.waitFor(() => expect(visible).toHaveBeenLastCalledWith(true, 'pending', '5'));
    await client.mutate({ mutation: applyFeatureResearch });
    await vi.waitFor(() => expect(visible).toHaveBeenLastCalledWith(true, 'pending', '6'));
  } finally {
    subscription.unsubscribe();
    client.stop();
  }
});

it('검색 반영 요청이 생기는 편집을 저장했을 때만 검색 반영 상태를 다시 읽는다', async () => {
  let failed = true;
  const reads = vi.fn();
  const client = new ApolloClient({
    cache: new InMemoryCache(),
    link: ApolloLink.from([
      productContentReviewRefreshLink,
      new ApolloLink(
        operation =>
          new Observable(observer => {
            if (operation.operationType === 'query') {
              reads();
              observer.next({ data: { productContentSyncStatus: null } });
            } else if (failed) {
              observer.next({ errors: [{ message: 'Unable to save' }] });
            } else {
              observer.next({ data: { saved: { __typename: 'FixtureMutationResult' } } });
            }
            observer.complete();
          })
      ),
    ]),
  });
  const subscription = client
    .watchQuery({
      query: ProductContentSyncStatusOnIndexProductButtonDocument,
      variables: { slug: 'fixture' },
      fetchPolicy: 'network-only',
    })
    .subscribe({ error: () => {} });
  const saveTags = gql`
    mutation FixtureSaveTags {
      saved: updateProductTags(slug: "fixture", input: { tagNames: ["tag"] }) {
        __typename
      }
    }
  `;
  const registerCompany = gql`
    mutation FixtureRegisterCompany {
      saved: registerProductCompany(input: { slug: "fixture", companySlug: "company" }) {
        __typename
      }
    }
  `;
  try {
    await vi.waitFor(() => expect(reads).toHaveBeenCalledTimes(1));
    await expect(client.mutate({ mutation: saveTags })).rejects.toThrow('Unable to save');
    failed = false;
    await client.mutate({ mutation: registerCompany });
    expect(reads).toHaveBeenCalledTimes(1);
    await client.mutate({ mutation: saveTags });
    await vi.waitFor(() => expect(reads).toHaveBeenCalledTimes(2));
  } finally {
    subscription.unsubscribe();
    client.stop();
  }
});

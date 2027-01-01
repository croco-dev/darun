import { gql } from '@apollo/client';
import { CombinedGraphQLErrors } from '@apollo/client/errors';
import { useMutation, useQuery } from '@apollo/client/react';
import {
  PublishProductOnPublishProductButtonDocument,
  TempProductOnPublishProductButtonDocument,
} from '@darun/provider-graphql';
import { notifications } from '@mantine/notifications';
import { useState } from 'react';

gql`
  query TempProductOnPublishProductButton($slug: String!) {
    tempProductBySlug(slug: $slug) {
      id
      publishedAt
    }
  }
  mutation PublishProductOnPublishProductButton($input: PublishProductInput!) {
    publishProduct(input: $input) {
      product {
        id
        publishedAt
      }
    }
  }
`;

export type PublishProductButtonProps = {
  slug: string;
  onPublished?: (productId: string) => void;
};

type PublishConfirmation = { kind: 'review'; reviewToken: string } | { kind: 'legacy' };

export function usePublishProductButton({ slug, onPublished }: PublishProductButtonProps) {
  const [rejectedReviewToken, setRejectedReviewToken] = useState<string>();
  const {
    data,
    loading: isQueryLoading,
    error: queryError,
  } = useQuery(TempProductOnPublishProductButtonDocument, {
    variables: {
      slug,
    },
  });
  const [publishProductMutation, { loading: isPublishing }] = useMutation(
    PublishProductOnPublishProductButtonDocument,
    {
      refetchQueries: [TempProductOnPublishProductButtonDocument],
      update: (_cache, { data }) => {
        const productId = data?.publishProduct?.product?.id;
        // The publication has committed even if the subsequent status query fails.
        if (productId && onPublished) queueMicrotask(() => onPublished(productId));
      },
      onCompleted: data => {
        const productId = data?.publishProduct?.product?.id;
        if (productId) {
          notifications.show({
            message: '서비스가 노출 설정되었습니다.',
            color: 'teal',
          });
        }
      },
    }
  );

  const publishProduct = async (confirmation: PublishConfirmation) => {
    if (isPublishing || Boolean(data?.tempProductBySlug?.publishedAt)) {
      return;
    }
    const reviewToken = confirmation.kind === 'review' ? confirmation.reviewToken : undefined;
    if (confirmation.kind === 'review' && (typeof reviewToken !== 'string' || !reviewToken.trim())) return;

    try {
      await publishProductMutation({
        variables: {
          input: {
            slug,
            ...(reviewToken !== undefined && { reviewToken }),
          },
        },
      });
    } catch (error) {
      if (
        CombinedGraphQLErrors.is(error) &&
        error.errors.some(({ extensions }) => extensions?.code === 'product/publish-review-changed')
      ) {
        setRejectedReviewToken(reviewToken);
        return;
      }
      notifications.show({
        message: error instanceof Error ? error.message : '서비스를 발행하지 못했습니다.',
        color: 'red',
      });
      console.error('mutation failed:', error);
    }
  };
  return {
    loading: isQueryLoading || isPublishing,
    isPublished: Boolean(data?.tempProductBySlug?.publishedAt),
    statusUnknown: Boolean(queryError) && !data?.tempProductBySlug,
    publishProduct,
    rejectedReviewToken,
    clearRejectedReview: () => setRejectedReviewToken(undefined),
  };
}

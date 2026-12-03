import { gql } from '@apollo/client';
import { skipToken, useMutation, useQuery } from '@apollo/client/react';
import { AdminProductLinkChecksDocument, CheckAdminProductLinkDocument } from '@darun/provider-graphql';
import { useEffect, useState } from 'react';

gql`
  query AdminProductLinkChecks($productId: ID!) {
    adminProductLinkChecks(productId: $productId) {
      linkId
      state
      observation {
        checkedAt
        checkedUrl
        status
        httpStatus
        redirectHost
      }
      previousObservation {
        checkedAt
        checkedUrl
        status
        httpStatus
        redirectHost
      }
    }
  }

  mutation CheckAdminProductLink($productId: ID!, $linkId: ID!, $requestId: ID!) {
    checkAdminProductLink(productId: $productId, linkId: $linkId, requestId: $requestId)
  }
`;

export function useAdminProductLinkChecks(productId: string | undefined) {
  const [mutate] = useMutation(CheckAdminProductLinkDocument, { fetchPolicy: 'no-cache' });
  const [requests, setRequests] = useState<Record<string, 'pending' | 'failed' | undefined>>({});
  const { data, previousData, error, refetch, startPolling, stopPolling } = useQuery(
    AdminProductLinkChecksDocument,
    productId
      ? { variables: { productId }, fetchPolicy: 'network-only', context: { queryDeduplication: false } }
      : skipToken
  );
  const checks = (data ?? previousData)?.adminProductLinkChecks;
  const hasActiveCheck = data?.adminProductLinkChecks?.some(check => check.state === 'InProgress') ?? false;
  useEffect(() => {
    if (!hasActiveCheck || !productId) return;
    startPolling(1500);
    return stopPolling;
  }, [hasActiveCheck, productId, startPolling, stopPolling]);

  async function checkLink(linkId: string) {
    if (!productId || requests[linkId] === 'pending') return;
    setRequests(current => ({ ...current, [linkId]: 'pending' }));
    let failed = false;
    try {
      await mutate({ variables: { productId, linkId, requestId: crypto.randomUUID() } });
    } catch {
      failed = true;
    } finally {
      await refetch().catch(() => undefined);
      setRequests(current => ({ ...current, [linkId]: failed ? 'failed' : undefined }));
    }
  }

  return { checkLink, checks, checksError: Boolean(error), refreshChecks: refetch, requests };
}

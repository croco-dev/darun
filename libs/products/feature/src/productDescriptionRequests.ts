'use client';

// Keep uncertain requests in this tab across reloads, independently for every target.
type DescriptionRequest = { generationSlug: string; evidenceIds?: string[] } | { retryJobId: string };

function storageKey(target: DescriptionRequest): string {
  if ('retryJobId' in target) return `darun:description-request:v1:retry:${encodeURIComponent(target.retryJobId)}`;

  const key = `darun:description-request:v1:generate:${encodeURIComponent(target.generationSlug)}`;
  if (target.evidenceIds == null) return key;

  const ids = [...target.evidenceIds].sort((left, right) => (left < right ? -1 : left > right ? 1 : 0));
  return `${key}:${encodeURIComponent(JSON.stringify(ids))}`;
}

export function getProductDescriptionRequestId(target: DescriptionRequest): string {
  const key = storageKey(target);
  const existing = sessionStorage.getItem(key);
  if (existing) return existing;
  const requestId = crypto.randomUUID();
  // If persistence is unavailable, fail before sending an unrecoverable mutation.
  sessionStorage.setItem(key, requestId);
  return requestId;
}

export function acknowledgeProductDescriptionRequest(target: DescriptionRequest, requestId: string): void {
  const key = storageKey(target);
  if (sessionStorage.getItem(key) === requestId) sessionStorage.removeItem(key);
}

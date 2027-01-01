import { APIConnectionError } from 'openai/error';

export interface RetryOptions {
  maxRetries?: number;
  baseDelay?: number;
  maxDelay?: number;
  signal?: AbortSignal;
  deadline?: Date;
}

export class RetryableError extends Error {
  constructor(
    message: string,
    public readonly statusCode?: number,
    public readonly cause?: unknown
  ) {
    super(message);
    this.name = 'RetryableError';
  }
}

/** A model can answer the same request correctly the next time, so an answer that fails validation is worth another try. */
export function acceptAnswer<T>(validate: () => T): T {
  try {
    return validate();
  } catch (error) {
    throw new RetryableError(error instanceof Error ? error.message : String(error), undefined, error);
  }
}

export class AbortError extends Error {
  constructor(message = 'Operation was aborted') {
    super(message);
    this.name = 'AbortError';
  }
}

export function isAbortError(error: unknown): boolean {
  if (error instanceof AbortError) {
    return true;
  }
  if (error instanceof Error) {
    if (error.name === 'AbortError') {
      return true;
    }
    const message = error.message.toLowerCase();
    if (message.includes('aborted') || message.includes('aborterror')) {
      return true;
    }
  }
  return false;
}

/** RFC 9110 lets a client repeat a request that ended in 408, and providers send it when their own model call times out. */
function isRetryableStatus(status: number): boolean {
  return status === 408 || status === 429 || status >= 500;
}

export function isRetryableError(error: unknown): boolean {
  // Includes APIConnectionTimeoutError, but not the SDK's separate APIUserAbortError.
  if (error instanceof APIConnectionError) return true;
  if (typeof error === 'object' && error !== null && 'retryable' in error && error.retryable === true) return true;
  if (typeof error === 'object' && error !== null && 'status' in error && typeof error.status === 'number')
    return isRetryableStatus(error.status);
  if (error instanceof RetryableError) {
    const statusCode = error.statusCode;
    if (statusCode !== undefined) {
      return isRetryableStatus(statusCode) && statusCode < 600;
    }
    return true;
  }

  if (error instanceof Error) {
    const message = error.message.toLowerCase();
    if (message.includes('rate limit') || message.includes('429')) {
      return true;
    }
    if (message.includes('timeout') || message.includes('etimedout') || message.includes('econnreset')) {
      return true;
    }
  }

  return false;
}

function is4xxError(error: unknown): boolean {
  if (error instanceof RetryableError && error.statusCode !== undefined) {
    return error.statusCode >= 400 && error.statusCode < 500;
  }

  if (error instanceof Error) {
    const statusMatch = error.message.match(/\b(\d{3})\b/);
    if (statusMatch) {
      const statusCode = parseInt(statusMatch[1], 10);
      return statusCode >= 400 && statusCode < 500;
    }
  }

  return false;
}

function is429Error(error: unknown): boolean {
  if (error instanceof RetryableError && error.statusCode !== undefined) {
    return error.statusCode === 429;
  }

  if (typeof error === 'object' && error !== null && 'status' in error && typeof error.status === 'number') {
    return error.status === 429;
  }

  if (error instanceof Error) {
    const message = error.message.toLowerCase();
    return message.includes('429') || message.includes('rate limit');
  }

  return false;
}

function isRequestTimeoutError(error: unknown): boolean {
  if (error instanceof RetryableError) return error.statusCode === 408;
  return typeof error === 'object' && error !== null && 'status' in error && error.status === 408;
}

export function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  if (!signal) return new Promise(resolve => setTimeout(resolve, ms));
  signal.throwIfAborted();
  const abortSignal: AbortSignal = signal;

  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      abortSignal.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    function onAbort() {
      clearTimeout(timeout);
      abortSignal.removeEventListener('abort', onAbort);
      try {
        abortSignal.throwIfAborted();
        reject(new AbortError());
      } catch (error) {
        reject(error);
      }
    }

    abortSignal.addEventListener('abort', onAbort, { once: true });
    if (abortSignal.aborted) onAbort();
  });
}

function getRetryAfterDelay(error: unknown): number | undefined {
  const responseError = error instanceof RetryableError ? error.cause : error;
  if (!responseError || typeof responseError !== 'object') return undefined;

  const headers = (responseError as { headers?: unknown }).headers;
  if (!headers || typeof headers !== 'object') return undefined;

  const getter = (headers as { get?: unknown }).get;
  const value =
    typeof getter === 'function'
      ? getter.call(headers, 'retry-after')
      : Object.entries(headers).find(([name]) => name.toLowerCase() === 'retry-after')?.[1];
  if (typeof value !== 'string') {
    return undefined;
  }

  const trimmedValue = value.trim();
  if (!trimmedValue) return undefined;

  const seconds = Number(trimmedValue);
  if (/^\d+(?:\.\d+)?$/.test(trimmedValue) && Number.isFinite(seconds)) {
    return seconds * 1000;
  }

  const dateMs = Date.parse(trimmedValue);
  return Number.isNaN(dateMs) ? undefined : Math.max(dateMs - Date.now(), 0);
}

export async function withRetry<T>(fn: () => Promise<T>, options: RetryOptions = {}): Promise<T> {
  const { maxRetries = 3, baseDelay = 1000, maxDelay = 30000, signal, deadline } = options;

  let lastError: unknown;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      signal?.throwIfAborted();
      return await fn();
    } catch (error) {
      lastError = error;

      // Aborts are caller intent, never a retryable class.
      if (isAbortError(error)) {
        throw error;
      }

      if (is4xxError(error) && !is429Error(error) && !isRequestTimeoutError(error)) {
        throw error;
      }

      if (!isRetryableError(error)) {
        throw error;
      }

      if (attempt === maxRetries) {
        break;
      }

      const retryAfterDelay = is429Error(error) ? getRetryAfterDelay(error) : undefined;
      const exponentialDelay = baseDelay * Math.pow(2, attempt);
      const jitter = Math.random() * baseDelay;
      const delay = retryAfterDelay ?? Math.min(exponentialDelay + jitter, maxDelay);

      if (deadline && deadline.getTime() - Date.now() <= delay) break;

      await sleep(delay, signal);
      if (deadline && Date.now() >= deadline.getTime()) break;
    }
  }

  throw lastError;
}

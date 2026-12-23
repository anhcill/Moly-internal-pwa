import { ApiClientError, bffApi } from './apiClient';

export function needsCheck(error: unknown) {
  return !(error instanceof ApiClientError) || error.isTimeout || error.isNetworkError ||
    error.status < 400 || error.status === 408 || error.status >= 500;
}

export async function checkBeforeRetry(kind: string, key: string) {
  const recorded = await bffApi.checkCash(kind, key);
  return recorded ? 'recorded' : 'retry';
}

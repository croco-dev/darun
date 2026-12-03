import { AsyncLocalStorage } from 'node:async_hooks';

export const productLinkCheckRequestScope = new AsyncLocalStorage<true>();

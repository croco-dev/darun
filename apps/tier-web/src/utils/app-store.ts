export function getAppStoreUrl(appStoreId: string): string {
  // Apps are registered from the Korean store. Without a country Apple opens the US store, where some of them are missing.
  return `https://apps.apple.com/kr/app/${appStoreId}`;
}

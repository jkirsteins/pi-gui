import brand from "../../../../../branding/brand.json";

export const APP_STORE_LINK = { name: brand.appName, url: brand.appStoreUrl } as const;

export function openAppStoreLink(openExternal: (url: string) => Promise<unknown>): void {
  void openExternal(APP_STORE_LINK.url).catch(() => undefined);
}

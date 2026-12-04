/**
 * Asset URLs for the store's models. Normally they're served from public/ (BASE_URL-relative);
 * a host that keeps models elsewhere (a claude.ai artifact stores .glb files as blob assets) passes
 * a map from the public path to wherever the file really lives.
 */
let assetMap: Record<string, string> = {};

export function setAssetMap(map: Record<string, string>) {
  assetMap = { ...map };
}

export function assetUrl(url: string): string {
  const rel = url.replace(/^(\.\/|\/)/, '').replace(import.meta.env.BASE_URL.replace(/^\.?\//, ''), '');
  return assetMap[rel] ?? url;
}

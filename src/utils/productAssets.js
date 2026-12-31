/**
 * Static ES asset loader for extracted product illustrations.
 * Vite bundles all 100 extracted transparent PNGs via import.meta.glob,
 * with a clean fallback to the master sheet if an individual image is absent.
 */

import masterSheetUrl from '../assets/products/product-sheet.jpg';

const spriteModules = import.meta.glob('../assets/products/items/*.png', {
  eager: true,
  import: 'default',
});

const spriteByFilename = {};
for (const [path, url] of Object.entries(spriteModules)) {
  const filename = path.split('/').pop();
  if (filename) {
    spriteByFilename[filename] = url;
  }
}

export const extractedSpriteCount = Object.keys(spriteByFilename).length;

export function getProductImage(imageFile) {
  return spriteByFilename[imageFile] || masterSheetUrl;
}

export function hasIndividualSprite(imageFile) {
  return Boolean(spriteByFilename[imageFile]);
}

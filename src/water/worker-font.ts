/** Workers have their own font set. Reuse the page's hashed, preloaded
 * variable fonts, including their original range of weights. */
export interface WorkerFont {
  url: string;
  weight: string;
}

export async function loadFace(font: WorkerFont) {
  const face = new FontFace('Flight', `url("${font.url}")`, { weight: font.weight });
  const loaded = await Promise.race([face.load(), new Promise<null>(r => setTimeout(() => r(null), 1500))]);
  if (!loaded) throw new Error('Font unavailable');
  (self as unknown as { fonts: FontFaceSet }).fonts.add(loaded);
  return face.family;
}

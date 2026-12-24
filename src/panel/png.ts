// A board's SVG as PNG bytes, drawn by the page itself at twice its size, or
// null where the page cannot draw it.

const SCALE = 2;

export async function rasterize(svg: string): Promise<Uint8Array | null> {
  const image = new Image();
  const loaded = new Promise<boolean>((resolve) => {
    image.onload = () => resolve(true);
    image.onerror = () => resolve(false);
  });
  image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  if (!await loaded) return null;
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(image.naturalWidth * SCALE));
  canvas.height = Math.max(1, Math.round(image.naturalHeight * SCALE));
  canvas.getContext('2d')?.drawImage(image, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  return blob === null ? null : new Uint8Array(await blob.arrayBuffer());
}

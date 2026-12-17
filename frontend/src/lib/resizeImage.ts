// Slightly above the backend's 1920px limit, so the backend still does the final resize.
const MAX_DIMENSION_PIXELS = 2400;
const JPEG_QUALITY = 0.9;

// Only camera JPEGs: re-encoding PNG/WebP to JPEG would lose transparency.
const RESIZABLE_TYPE = "image/jpeg";

// Best-effort: on any failure the original file is uploaded.
export async function shrinkPhotoForUpload(file: File): Promise<File> {
  if (file.type !== RESIZABLE_TYPE) return file;

  try {
    const image = await loadImage(file);
    const width = image.naturalWidth;
    const height = image.naturalHeight;
    const scale = MAX_DIMENSION_PIXELS / Math.max(width, height);
    if (scale >= 1) return file;

    const canvas = drawScaled(image, Math.round(width * scale), Math.round(height * scale));
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, RESIZABLE_TYPE, JPEG_QUALITY),
    );
    if (!blob || blob.size >= file.size) return file;

    return new File([blob], file.name, { type: RESIZABLE_TYPE, lastModified: file.lastModified });
  } catch {
    return file;
  }
}

// <img> rather than createImageBitmap, which doesn't apply EXIF orientation reliably everywhere.
async function loadImage(file: File): Promise<HTMLImageElement> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = objectUrl;
    await image.decode();
    return image;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

// Halving step by step avoids the aliasing of one large downscale.
function drawScaled(source: HTMLImageElement, targetWidth: number, targetHeight: number): HTMLCanvasElement {
  let current: CanvasImageSource = source;
  let currentWidth = source.naturalWidth;
  let currentHeight = source.naturalHeight;

  for (;;) {
    const nextWidth = Math.max(targetWidth, Math.round(currentWidth / 2));
    const nextHeight = Math.max(targetHeight, Math.round(currentHeight / 2));

    const canvas = document.createElement("canvas");
    canvas.width = nextWidth;
    canvas.height = nextHeight;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Canvas 2D context unavailable");
    context.imageSmoothingQuality = "high";
    context.drawImage(current, 0, 0, nextWidth, nextHeight);

    if (nextWidth === targetWidth && nextHeight === targetHeight) return canvas;

    current = canvas;
    currentWidth = nextWidth;
    currentHeight = nextHeight;
  }
}

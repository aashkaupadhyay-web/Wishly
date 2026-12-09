/**
 * Browser-only image helpers shared by Save a product and Discover. Nothing here uploads anything:
 * images are drawn to a canvas and text is read locally with Tesseract.js.
 */

/** Draws the image to a canvas. `longSide` is the target size of the longer edge (small images are upscaled up to `maxScale`). */
export async function rasterize(src: string, longSide: number, mime: "image/png" | "image/jpeg", maxScale = 1): Promise<string> {
  const img = new Image();
  img.src = src;
  await img.decode();
  const w = img.naturalWidth || img.width || longSide;
  const h = img.naturalHeight || img.height || longSide;
  const scale = Math.min(maxScale, longSide / Math.max(w, h));
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(w * scale));
  c.height = Math.max(1, Math.round(h * scale));
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.drawImage(img, 0, 0, c.width, c.height);
  return mime === "image/png" ? c.toDataURL("image/png") : c.toDataURL("image/jpeg", 0.8);
}

/** Reads text from the image entirely in the browser (Tesseract.js). Nothing is uploaded. */
export async function readText(src: string, onProgress: (pct: number) => void): Promise<string> {
  const png = await rasterize(src, 1400, "image/png", 3);
  const { createWorker } = await import("tesseract.js");
  const worker = await createWorker("eng", 1, {
    logger: (m: { status: string; progress: number }) => {
      if (m.status === "recognizing text") onProgress(Math.round(m.progress * 100));
    },
  });
  try {
    const { data } = await worker.recognize(png);
    return data.text;
  } finally {
    await worker.terminate();
  }
}

/** Reads a user-chosen image file as a data URL, with the same type/size limits everywhere. */
export function readImageFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!/^image\/(png|jpeg|webp)$/.test(file.type) || file.size > 8_000_000) {
      reject(new Error("Please choose a PNG, JPEG or WebP image under 8 MB."));
      return;
    }
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("Couldn't read that file."));
    reader.readAsDataURL(file);
  });
}

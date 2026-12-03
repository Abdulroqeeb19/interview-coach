import { app } from "electron";
import { join } from "node:path";

/** OCR reads at most this many pages; a longer CV is truncated to this window. */
export const MAX_OCR_PAGES = 8;

/** Loads the canvas binary; the Windows package is checked at build time. */
async function loadCanvas(): Promise<typeof import("@napi-rs/canvas")> {
  try {
    return await import("@napi-rs/canvas");
  } catch {
    throw new Error("the native canvas library is missing from this build.");
  }
}

/** Renders PDF pages to PNG so an image-only file can be read by OCR. */
export async function pdfPageImages(data: Uint8Array): Promise<Buffer[]> {
  const { createCanvas } = await loadCanvas();
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const task = pdfjs.getDocument({ data, useSystemFonts: false, disableFontFace: true });
  const doc = await task.promise;
  const images: Buffer[] = [];
  try {
    for (let index = 1; index <= Math.min(doc.numPages, MAX_OCR_PAGES); index += 1) {
      const page = await doc.getPage(index);
      const viewport = page.getViewport({ scale: 2 });
      const canvas = createCanvas(Math.ceil(viewport.width), Math.ceil(viewport.height));
      const context = canvas.getContext("2d");
      await page.render({
        canvas: canvas as unknown as HTMLCanvasElement,
        canvasContext: context as unknown as CanvasRenderingContext2D,
        viewport,
      }).promise;
      images.push(canvas.toBuffer("image/png"));
      page.cleanup();
    }
  } finally {
    await task.destroy();
  }
  return images;
}

/** Reads English text from page images with the bundled language data, not the network. */
export async function ocrImages(images: Buffer[]): Promise<string> {
  if (!images.length) return "";
  const { createWorker } = await import("tesseract.js");
  const base = app.isPackaged ? process.resourcesPath : join(app.getAppPath(), "resources");
  const worker = await createWorker("eng", undefined, {
    langPath: join(base, "tesseract"),
    cachePath: join(app.getPath("userData"), "ocr"),
  });
  try {
    const pages: string[] = [];
    for (const image of images) {
      const { data } = await worker.recognize(image);
      pages.push(data.text);
    }
    return pages.join("\n");
  } finally {
    await worker.terminate();
  }
}

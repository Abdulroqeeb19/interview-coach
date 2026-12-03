import { dialog } from "electron";
import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import mammoth from "mammoth";
import { cleanCvText, MAX_CV_CHARS, needsOcr } from "../shared/cv";
import type { CvImport } from "../shared/types";

const MAX_IMPORT_BYTES = 10 * 1024 * 1024;

async function pdfText(data: Uint8Array): Promise<string> {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const loadingTask = pdfjs.getDocument({ data, useSystemFonts: false });
  const doc = await loadingTask.promise;
  try {
    const pages: string[] = [];
    for (let index = 1; index <= doc.numPages; index += 1) {
      const page = await doc.getPage(index);
      const content = await page.getTextContent();
      pages.push(content.items.map((item) => ("str" in item ? item.str : "")).join(" "));
    }
    return pages.join("\n");
  } finally {
    await loadingTask.destroy();
  }
}

/** Extracts one CV file. Exported so the packaged smoke test can exercise it without a dialog. */
export async function importCvFile(file: string): Promise<CvImport> {
  const extension = path.extname(file).toLowerCase();
  if (![".pdf", ".docx", ".txt", ".md"].includes(extension)) {
    throw new Error("Use a PDF, DOCX, TXT or MD file.");
  }
  const info = await stat(file);
  if (info.size > MAX_IMPORT_BYTES) {
    throw new Error("That file is larger than 10 MB. Export a smaller CV and try again.");
  }

  const buffer = await readFile(file);
  let raw = "";
  if (extension === ".pdf") {
    raw = await pdfText(new Uint8Array(buffer));
    // An image-only PDF has no text layer, so read its pages on this PC instead.
    if (needsOcr(raw)) {
      try {
        const { ocrImages, pdfPageImages } = await import("./ocr");
        const scanned = await ocrImages(await pdfPageImages(new Uint8Array(buffer)));
        if (!needsOcr(scanned)) raw = scanned;
      } catch (error) {
        const reason = error instanceof Error ? error.message : String(error);
        throw new Error(
          `The PDF has no text layer and OCR failed: ${reason} Paste the text instead.`,
        );
      }
    }
  } else if (extension === ".docx") {
    raw = (await mammoth.extractRawText({ buffer })).value;
  } else {
    raw = buffer.toString("utf8");
  }

  const text = cleanCvText(raw);
  if (!text) {
    throw new Error("No text was found in that file, even with OCR; paste the text instead.");
  }

  return {
    name: path.basename(file).slice(0, 120),
    text: text.slice(0, MAX_CV_CHARS),
    truncated: text.length > MAX_CV_CHARS,
  };
}

/** Opens a picker, extracts the text, and caps it. Returns null when the picker is cancelled. */
export async function importCv(): Promise<CvImport | null> {
  const result = await dialog.showOpenDialog({
    title: "Import your CV",
    buttonLabel: "Import",
    properties: ["openFile"],
    filters: [
      { name: "CV files", extensions: ["pdf", "docx", "txt", "md"] },
      { name: "All files", extensions: ["*"] },
    ],
  });
  const file = result.filePaths[0];
  if (result.canceled || !file) return null;
  return importCvFile(file);
}

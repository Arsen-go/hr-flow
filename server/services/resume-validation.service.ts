import "server-only";
import yauzl from "yauzl";
import { HttpError } from "@/server/http";
import { validateDocument } from "@/server/services/text-extraction.service";

function boundedNumber(value: string | undefined, fallback: number, maximum: number) {
  const number = Number(value);
  return Number.isSafeInteger(number) && number > 0 ? Math.min(number, maximum) : fallback;
}

export const MAX_CV_SIZE = boundedNumber(process.env.CV_MAX_FILE_SIZE_MB, 10, 10) * 1024 * 1024;
export const MAX_BATCH_SIZE = boundedNumber(process.env.CV_MAX_BATCH_SIZE, 50, 50);
const MAX_DOCX_UNCOMPRESSED = 40 * 1024 * 1024;
const DOCX_MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

function validateDocxArchive(bytes: Buffer) {
  return new Promise<void>((resolve, reject) => {
    yauzl.fromBuffer(bytes, { lazyEntries: true, validateEntrySizes: true }, (error, zip) => {
      if (error || !zip) { reject(new HttpError(400, "Invalid DOCX file")); return; }
      let totalSize = 0;
      let entries = 0;
      let hasContentTypes = false;
      let hasDocument = false;
      let settled = false;
      const fail = () => { if (!settled) { settled = true; zip.close(); reject(new HttpError(400, "Invalid or oversized DOCX file")); } };
      zip.on("error", fail);
      zip.on("entry", entry => {
        entries += 1;
        totalSize += entry.uncompressedSize;
        if (entries > 2000 || totalSize > MAX_DOCX_UNCOMPRESSED || entry.generalPurposeBitFlag & 1) { fail(); return; }
        if (entry.fileName === "[Content_Types].xml") hasContentTypes = true;
        if (entry.fileName === "word/document.xml") hasDocument = true;
        zip.readEntry();
      });
      zip.on("end", () => { if (settled) return; settled = true; if (hasContentTypes && hasDocument) resolve(); else reject(new HttpError(400, "Invalid DOCX file")); });
      zip.readEntry();
    });
  });
}

export async function validateResumeFile(originalFileName: string, bytes: Buffer) {
  if (!originalFileName || originalFileName.length > 255) throw new HttpError(400, "Invalid file name");
  if (bytes.length === 0 || bytes.length > MAX_CV_SIZE) throw new HttpError(400, "Each CV must be 10 MB or smaller");
  const extension = originalFileName.toLowerCase().split(".").pop();
  if (extension === "pdf") {
    if (bytes.subarray(0, 5).toString("ascii") !== "%PDF-") throw new HttpError(400, "File content is not a PDF");
    try { await validateDocument(bytes, "application/pdf"); }
    catch (error) { throw new HttpError(400, error instanceof Error ? error.message : "Invalid PDF file"); }
    return "application/pdf";
  }
  if (extension === "docx") {
    if (bytes.subarray(0, 4).toString("hex") !== "504b0304") throw new HttpError(400, "File content is not a DOCX");
    await validateDocxArchive(bytes);
    try { await validateDocument(bytes, DOCX_MIME); }
    catch (error) { throw new HttpError(400, error instanceof Error ? error.message : "Invalid DOCX file"); }
    return DOCX_MIME;
  }
  throw new HttpError(400, "Only PDF and DOCX files are supported");
}

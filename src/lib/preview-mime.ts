/**
 * Dateiarten, die der Browser selbst sicher anzeigt: PDF (eingebauter Betrachter) und Rasterbilder.
 * Sie kommen ohne CSP-Sandbox (Chrome zeigt PDFs darin nicht an) und ohne externen Betrachter.
 * SVG und HTML bleiben in der Sandbox, weil sie Skripte enthalten können (#52).
 */
export function nativePreview(mime: string): boolean {
  return mime === "application/pdf" || /^image\/(png|jpeg|gif|webp|avif|bmp)$/.test(mime);
}

const BY_EXT: Record<string, string> = {
  pdf: "application/pdf", png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp",
  avif: "image/avif", bmp: "image/bmp", svg: "image/svg+xml", txt: "text/plain", md: "text/markdown", csv: "text/csv",
  doc: "application/msword", docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xls: "application/vnd.ms-excel", xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  odt: "application/vnd.oasis.opendocument.text", ods: "application/vnd.oasis.opendocument.spreadsheet", xml: "application/xml",
};

/** Dateiart: gespeichert, sonst aus der Endung des Namens (für Stellen, die nur Name und ID kennen). */
export function mimeOf(mime: string | null | undefined, name: string): string {
  if (mime && mime !== "application/octet-stream") return mime;
  return BY_EXT[name.split(".").pop()?.toLowerCase() ?? ""] ?? mime ?? "application/octet-stream";
}

/**
 * Dateiarten, die der Browser selbst sicher anzeigt: PDF (eingebauter Betrachter) und Rasterbilder.
 * Sie kommen ohne CSP-Sandbox (Chrome zeigt PDFs darin nicht an) und ohne externen Betrachter.
 * SVG und HTML bleiben in der Sandbox, weil sie Skripte enthalten können (#52).
 */
export function nativePreview(mime: string): boolean {
  return mime === "application/pdf" || /^image\/(png|jpeg|gif|webp|avif|bmp)$/.test(mime);
}

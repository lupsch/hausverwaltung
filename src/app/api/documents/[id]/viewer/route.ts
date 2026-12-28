import type { NextRequest } from "next/server";
import { auth } from "@/auth";

// Für HTML/Attribut-Kontext escapen.
function esc(s: string) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

// Basis-URL ist der Mudex-Host: er lädt Skripte, Styles und Worker relativ dazu (mit der eigenen Origin als Basis 404)
const MUDEX_BASE = "https://www.mudex.org/wc/";
const MUDEX_SCRIPT = `${MUDEX_BASE}mudex.js`;

/**
 * Liefert eine eigenständige HTML-Seite, die das Mudex File-Display
 * (Blazor-WASM-Webcomponent) hostet. Wird per <iframe src> eingebunden, damit
 * (a) die globalen Mudex-Styles das App-Layout nicht zerlegen und (b) Blazor
 * eine gültige Base-URI hat (srcdoc/about:srcdoc funktioniert mit Blazor nicht).
 * Die eigentliche Datei wird über den zugriffsgeschützten Endpunkt
 * /api/documents/<id>?inline=1 geladen (Rechteprüfung dort).
 */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user) return new Response("Unauthorized", { status: 401 });

  const { id } = await params;
  const sp = new URL(req.url).searchParams;
  const mime = sp.get("mime") ?? "";
  const name = sp.get("name") ?? "Dokument";
  // src=att: noch nicht übernommener Mail-Anhang (#52), sonst Dokument
  const base = sp.get("src") === "att" ? "/api/inbound-attachments" : "/api/documents";
  const fileUrl = `${base}/${encodeURIComponent(id)}?inline=1`;

  const html = `<!doctype html>
<html>
<head>
<meta charset="utf-8">
<base href="${MUDEX_BASE}">
<style>html,body{margin:0;height:100%;background:#fff}mudex-file-display{display:block;width:100%;height:100vh}</style>
<script src="${MUDEX_SCRIPT}"></script>
</head>
<body>
<mudex-file-display data-src="${esc(fileUrl)}" content-type="${esc(mime)}" file-name="${esc(name)}"></mudex-file-display>
<script>
  // Datei von der eigenen Origin, nicht relativ zur Basis-URL des Mudex-Hosts
  for (const el of document.querySelectorAll("mudex-file-display[data-src]")) el.setAttribute("url", location.origin + el.dataset.src);
</script>
</body>
</html>`;

  return new Response(html, {
    headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" },
  });
}

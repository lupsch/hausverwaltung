"use client";

import { useEffect, useState } from "react";
import { Upload } from "lucide-react";
import { useTranslations } from "next-intl";

/**
 * Drag & Drop für alle Uploads (#337), einmal im Layout eingehängt:
 * - Datei über einem Formular/Dialog mit Datei-Feld → landet in diesem Feld.
 * - Datei sonst auf der Seite → öffnet den Hochladen-Dialog der Seite (Knopf mit `data-drop-open`)
 *   und legt sie dort hinein.
 * Ohne passendes Ziel öffnet der Browser die Datei nicht mehr (die App bleibt stehen).
 * Einfügen (Strg+V) einer Datei oder eines Screenshots geht an dieselben Ziele, ausgehend vom Fokus.
 */
const SCOPE = "[role=dialog], [role=alertdialog], form, [data-drop]";
const HL = ["ring-2", "ring-primary", "ring-offset-2"];

function isFiles(e: DragEvent) {
  return !!e.dataTransfer && [...e.dataTransfer.types].includes("Files");
}

/** Datei-Feld im nächstgelegenen Bereich um das Ziel; nur eindeutig (genau eines) */
function inputFor(target: EventTarget | null): HTMLInputElement | null {
  let el = target instanceof Element ? target.closest(SCOPE) : null;
  while (el) {
    const inputs = [...el.querySelectorAll<HTMLInputElement>("input[type=file]:not([disabled])")];
    if (inputs.length === 1) return inputs[0];
    if (inputs.length > 1) {
      const own = target instanceof Element ? target.closest<HTMLInputElement>("input[type=file]") : null;
      return own;
    }
    el = el.parentElement?.closest(SCOPE) ?? null;
  }
  // offener Dialog mit genau einem Datei-Feld, auch wenn neben den Dialog gezogen wird
  const open = [...document.querySelectorAll<HTMLElement>("[role=dialog]")].flatMap((d) => [...d.querySelectorAll<HTMLInputElement>("input[type=file]:not([disabled])")]);
  return open.length === 1 ? open[0] : null;
}

/** Eingefügte Bilder heißen im Browser meist „image.png“: mit Zeitstempel eindeutig benennen. */
function named(files: FileList): FileList {
  const dt = new DataTransfer();
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  const stamp = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}-${pad(d.getMinutes())}-${pad(d.getSeconds())}`;
  for (const f of files) dt.items.add(/^image\.\w+$/i.test(f.name) ? new File([f], `Bild ${stamp}.${f.name.split(".").pop()}`, { type: f.type }) : f);
  return dt.files;
}

function put(input: HTMLInputElement, files: FileList) {
  const dt = new DataTransfer();
  for (const f of input.multiple ? [...files] : [...files].slice(0, 1)) dt.items.add(f);
  input.files = dt.files;
  input.dispatchEvent(new Event("input", { bubbles: true }));
  input.dispatchEvent(new Event("change", { bubbles: true }));
}

const AREA = ["outline-2", "outline-dashed", "outline-primary", "outline-offset-4"];

export function FileDrop() {
  const t = useTranslations("documents");
  // sichtbare Rückmeldung beim Ziehen: ganze Seite (öffnet den Upload) oder das Formular mit dem Datei-Feld
  const [page, setPage] = useState(false);
  useEffect(() => {
    let lit: HTMLElement | null = null;
    let area: HTMLElement | null = null;
    let quiet: ReturnType<typeof setTimeout> | undefined;
    const light = (el: HTMLElement | null) => {
      if (lit === el) return;
      lit?.classList.remove(...HL);
      area?.classList.remove(...AREA);
      lit = el;
      area = el?.closest<HTMLElement>(SCOPE) ?? null;
      lit?.classList.add(...HL);
      area?.classList.add(...AREA);
    };
    const clear = () => {
      light(null);
      setPage(false);
    };
    const target = (e: DragEvent) => inputFor(e.target) ?? (document.querySelector<HTMLElement>("[data-drop-open]") && !document.querySelector("[role=dialog]") ? "open" : null);

    const over = (e: DragEvent) => {
      if (!isFiles(e)) return;
      e.preventDefault();
      const t = target(e);
      e.dataTransfer!.dropEffect = t ? "copy" : "none";
      light(t instanceof HTMLInputElement ? t : null);
      setPage(t === "open");
      // dragleave ist unzuverlässig (Kindelemente): ohne weiteres dragover kurz danach zurücksetzen
      clearTimeout(quiet);
      quiet = setTimeout(clear, 200);
    };
    const leave = (e: DragEvent) => {
      if (!e.relatedTarget) clear();
    };
    const deliver = (t: HTMLInputElement | "open" | null, files: FileList) => {
      if (t instanceof HTMLInputElement) return put(t, files);
      if (t !== "open") return;
      // Hochladen-Dialog öffnen und warten, bis sein Datei-Feld da ist
      document.querySelector<HTMLElement>("[data-drop-open]")!.click();
      const started = Date.now();
      const wait = () => {
        const input = document.querySelector<HTMLInputElement>("[role=dialog] input[type=file]");
        if (input) put(input, files);
        else if (Date.now() - started < 2000) requestAnimationFrame(wait);
      };
      requestAnimationFrame(wait);
    };
    const drop = (e: DragEvent) => {
      if (!isFiles(e)) return;
      e.preventDefault();
      clearTimeout(quiet);
      clear();
      const files = e.dataTransfer!.files;
      if (files.length) deliver(target(e), files);
    };
    const paste = (e: ClipboardEvent) => {
      const files = e.clipboardData?.files;
      if (!files?.length) return;
      const focus = document.activeElement;
      if (focus?.closest("[contenteditable=true]")) return; // Editor fügt Bilder selbst ein
      const t = inputFor(focus && focus !== document.body ? focus : null) ?? (document.querySelector<HTMLElement>("[data-drop-open]") && !document.querySelector("[role=dialog]") ? "open" : null);
      if (!t) return;
      e.preventDefault();
      deliver(t, named(files));
    };
    document.addEventListener("dragover", over);
    document.addEventListener("paste", paste);
    document.addEventListener("dragleave", leave);
    document.addEventListener("drop", drop);
    return () => {
      document.removeEventListener("dragover", over);
      document.removeEventListener("dragleave", leave);
      document.removeEventListener("drop", drop);
      document.removeEventListener("paste", paste);
    };
  }, []);
  if (!page) return null;
  return (
    <div className="pointer-events-none fixed inset-2 z-[60] flex items-center justify-center rounded-xl border-4 border-dashed border-primary bg-primary/5" data-testid="drop-overlay">
      <span className="flex items-center gap-2 rounded-lg bg-background px-4 py-2 text-sm font-medium shadow">
        <Upload className="size-4" />
        {t("dropHere")}
      </span>
    </div>
  );
}

import "server-only";
import { pingenOptionsOf } from "@/server/letter-price";
import type { LetterOptions, LetterProvider } from "@/server/letters";

const str = (v: FormDataEntryValue | null) => (typeof v === "string" ? v.trim() : "");

/** Versandweg aus dem Formular (ShippingFields); null = nur PDF. */
export function letterProviderOf(fd: FormData): LetterProvider | null {
  const p = str(fd.get("provider"));
  return p === "PINGEN" || p === "EPOST" ? p : null;
}

/** Versandoptionen aus dem Formular; „Versandart“ wird je Anbieter übersetzt. */
export function letterOptionsOf(fd: FormData, provider: LetterProvider): LetterOptions {
  if (provider === "PINGEN") return pingenOptionsOf(fd);
  const mode = str(fd.get("mode")); // standard | registered
  return { color: fd.get("color") === "on", duplex: fd.get("duplex") === "on", registered: mode === "registered" ? "Einwurf Einschreiben" : null };
}

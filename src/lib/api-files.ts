import type { NextRequest } from "next/server";
import { actAs } from "@/lib/act-as";
import type { ApiPrincipal } from "@/lib/api-auth";
import { catchRedirect, isBlank } from "@/lib/api-actions";
import { ApiWriteError } from "@/lib/api-error";
import { textToHtml } from "@/lib/mail-html";

// PDFs, Exporte und Vorlagen der Oberfläche für REST (/api/v1/files/{name}) und MCP (get_file):
// dieselben Routen, aufgerufen als Benutzer des Tokens. Rechte und Inhalt bleiben dort.

type Args = Record<string, unknown>;
type FileDef = { description: string; params: Record<string, string>; required?: string[]; run: (req: Request, a: Record<string, string>, raw: Args) => Promise<Response> };

const id = (v: string) => ({ params: Promise.resolve({ id: v }) });
const exportOf = (description: string, load: () => Promise<{ GET: (req: Request) => Promise<Response> }>, params: FileDef["params"] = {}, required: string[] = []): FileDef => ({
  description, params, required, run: async (req) => (await load()).GET(req),
});
const PROPERTY_YEAR = { propertyId: "Objekt-ID", year: "Jahr" };
const LOCALE = "optional: de | en | pt-BR";

export const FILES: Record<string, FileDef> = {
  statement: {
    description: "Betriebskostenabrechnung (PDF): Übersicht und alle Einzelabrechnungen; key = nur eine Einzelabrechnung, run = bestimmte Fassung (beides aus get_statement).",
    params: { ...PROPERTY_YEAR, key: "optional: key der Zeile", run: "optional: run.id" }, required: ["propertyId", "year"], run: async (req) => (await import("@/app/api/statements/pdf/route")).GET(req),
  },
  dunning: {
    description: "Letzte Mahnung bzw. Zahlungserinnerung (PDF) zu einer Sollstellung (chargeId) oder zu einem Vertrag (leaseId).", params: { chargeId: "Sollstellung", leaseId: "oder Mietvertrag" },
    run: async (req, a) => {
      if (!a.chargeId === !a.leaseId) throw new ApiWriteError("Genau eines angeben: chargeId, leaseId", 400);
      const url = new URL(req.url);
      if (a.leaseId) url.searchParams.set("by", "lease");
      return (await import("@/app/api/dunning/[chargeId]/pdf/route")).GET(new Request(url), { params: Promise.resolve({ chargeId: a.chargeId || a.leaseId }) });
    },
  },
  protocol: { description: "Übergabeprotokoll (PDF), gespeicherter Stand.", params: { id: "HandoverProtocol-ID", locale: LOCALE }, required: ["id"], run: async (req, a) => (await import("@/app/api/protocols/[id]/pdf/route")).GET(req, id(a.id)) },
  wohnungsgeber: {
    description: "Wohnungsgeberbestätigung (PDF) ohne Ablage; ablegen und versenden: Operationen create_wohnungsgeber, letter_wohnungsgeber, email_wohnungsgeber.",
    params: { leaseId: "Mietvertrag", name: "optional: Wohnungsgeber", address: "optional", place: "optional: Ort", signedOn: "optional: Datum" }, required: ["leaseId"], run: async (req, a) => (await import("@/app/api/leases/[id]/wohnungsgeber/route")).GET(req, id(a.leaseId)),
  },
  nameplates: {
    description: "Briefkasten- und Klingelschilder (PDF, A4 in Originalgröße) der laufenden und künftigen Mietverträge; Maße und Stil: Operation save_nameplates.",
    params: { propertyId: "Objekt", leaseIds: "optional: nur diese Mietverträge (kommagetrennt)", plates: "optional: nur diese Schilder, z. B. bell,mailbox", locale: LOCALE }, required: ["propertyId"], run: async (req) => (await import("@/app/api/nameplates/route")).GET(req),
  },
  payments: { description: "Zahlungsliste eines Mietvertrags (PDF): Sollstellungen mit Zahlungen, Zahler und Zuordnung.", params: { leaseId: "Mietvertrag", year: "optional: nur dieses Jahr" }, required: ["leaseId"], run: async (req, a) => (await import("@/app/api/leases/[id]/payments/route")).GET(req, id(a.leaseId)) },
  "meter-readings": {
    description: "Zählerstände (PDF) einer Einheit (unitId) oder eines ganzen Objekts (propertyId): je Zähler alle Ablesungen mit Verbrauch.",
    params: { unitId: "Einheit", propertyId: "oder Objekt", status: "optional: active | removed | all (Standard)", locale: LOCALE },
    run: async (req, a) => {
      if (!a.unitId === !a.propertyId) throw new ApiWriteError("Genau eines angeben: unitId, propertyId", 400);
      return a.unitId ? (await import("@/app/api/unit-file/[id]/meters/route")).GET(req, id(a.unitId)) : (await import("@/app/api/properties/[id]/meters/route")).GET(req, id(a.propertyId));
    },
  },
  "unit-dossier": { description: "Wohnungsakte (PDF) mit Zahlungen und Zählerständen.", params: { unitId: "Einheit", locale: LOCALE }, required: ["unitId"], run: async (req, a) => (await import("@/app/api/unit-file/[id]/pdf/route")).GET(req, id(a.unitId)) },
  listing: { description: "Inserat einer Wohnung (ZIP): Text, OpenImmo-XML, Fotos.", params: { unitId: "Einheit" }, required: ["unitId"], run: async (req, a) => (await import("@/app/api/unit-file/[id]/listing/route")).GET(req, id(a.unitId)) },
  "letter-preview": {
    description: "Vorschau eines Briefs (PDF), nichts wird gespeichert.",
    params: { recipient: "Anschrift mit Zeilenumbrüchen", subject: "Betreff", body: "Text oder HTML", place: "optional", date: "optional", personId: "optional: für Platzhalter", propertyId: "optional: Serienbrief", audience: "optional: MIETER | EIGENTUEMER", documentIds: "optional: Anlagen" },
    required: ["subject", "body"],
    run: async (_req, a, raw) => {
      const fd = new FormData();
      for (const [k, v] of Object.entries(a)) if (k !== "documentIds") fd.set(k, k === "body" && !/<[a-z][^>]*>/i.test(v) ? textToHtml(v) : v);
      for (const d of Array.isArray(raw.documentIds) ? raw.documentIds : String(raw.documentIds ?? "").split(",")) if (d) fd.append("documentIds", String(d));
      return (await import("@/app/api/letters/preview/route")).POST(new Request("http://localhost/", { method: "POST", body: fd }));
    },
  },
  "inbound-attachment": { description: "Anhang einer eingegangenen E-Mail (list_records inbound-email-attachment).", params: { id: "InboundEmailAttachment-ID" }, required: ["id"], run: async (req, a) => (await import("@/app/api/inbound-attachments/[id]/route")).GET(req as NextRequest, id(a.id)) },
  logo: { description: "Logo der Verwaltung.", params: {}, run: async () => (await import("@/app/api/logo/route")).GET() },
  "import-template": { description: "CSV-Vorlage für import_table.", params: { entity: "person | property | unit | reading" }, required: ["entity"], run: async (req, a) => (await import("@/app/api/import-template/[entity]/route")).GET(req, { params: Promise.resolve({ entity: a.entity }) }) },
  "anlage-v": exportOf("Anlage V (CSV).", () => import("@/app/api/export/anlage-v/route"), PROPERTY_YEAR, ["propertyId", "year"]),
  ea: exportOf("Einnahmen-Ausgaben-Journal (CSV).", () => import("@/app/api/export/ea/route"), PROPERTY_YEAR, ["propertyId", "year"]),
  datev: exportOf("DATEV-Buchungsstapel (EXTF, Windows-1252).", () => import("@/app/api/export/datev/route")),
  sepa: exportOf("SEPA-Lastschriften der offenen Posten (pain.008).", () => import("@/app/api/export/sepa/route")),
  transfer: {
    description: "Überweisungsdatei (pain.001) für offene Rechnungen; vermerkt an den Rechnungen, dass sie enthalten sind.", params: { documentIds: "Rechnungen (Dokument-IDs, kommagetrennt)", accountId: "Auftraggeberkonto mit IBAN" }, required: ["documentIds", "accountId"],
    run: async (_req, a, raw) => {
      const q = new URLSearchParams({ account: a.accountId });
      for (const d of Array.isArray(raw.documentIds) ? raw.documentIds : a.documentIds.split(",")) q.append("id", String(d).trim());
      return (await import("@/app/api/export/transfer/route")).GET(new Request(`http://localhost/?${q}`));
    },
  },
  transactions: exportOf("Umsatzliste (PDF) mit Filtern wie unter Finanzen → Umsätze, alle Treffer.", () => import("@/app/api/export/transactions/route"), {
    acc: "optional: Konto-ID", from: "optional: ab JJJJ-MM-TT", to: "optional: bis JJJJ-MM-TT", dir: "optional: EINGANG | AUSGANG", q: "optional: Suchtext", month: "optional: für Monat JJJJ-MM", min: "optional: Betrag ab", max: "optional: Betrag bis",
    zu: "optional: rent | cost | measure | loan | partner | transfer | none", nk: "optional: Abrechnungsjahr", flag: "optional: 1 = zur Prüfung", sort: "optional: Spalte:asc|desc, z. B. date:asc",
    cols: "optional: account,counterparty,iban,reference,note,booked,documents", ansicht: "optional: detail = Zuordnung ausführlich", locale: LOCALE,
  }),
  "open-items": exportOf("Offene Posten (CSV).", () => import("@/app/api/export/openitems/route")),
  persons: exportOf("Personen (CSV).", () => import("@/app/api/export/persons/route")),
  properties: exportOf("Objekte (CSV).", () => import("@/app/api/export/properties/route")),
  units: exportOf("Einheiten (CSV).", () => import("@/app/api/export/units/route")),
  tenants: exportOf("Mieterliste (CSV).", () => import("@/app/api/export/tenants/route")),
  tickets: exportOf("Tickets (CSV).", () => import("@/app/api/export/tickets/route")),
};
export const FILE_NAMES = Object.keys(FILES);
export const listFiles = () => Object.entries(FILES).map(([name, f]) => ({ name, description: f.description, params: f.params, required: f.required ?? [] }));

/** Datei erzeugen; Fehler der Route als ApiWriteError. */
export async function fileResponse(p: ApiPrincipal, name: string, args: Args = {}): Promise<Response> {
  const def = Object.hasOwn(FILES, name) ? FILES[name] : undefined;
  if (!def) throw new ApiWriteError(`Unbekannte Datei: ${name}. Möglich: ${FILE_NAMES.join(", ")}`, 404);
  const extra = Object.keys(args).filter((k) => !(k in def.params));
  if (extra.length) throw new ApiWriteError(`Unbekannte Parameter: ${extra.join(", ")}. Möglich: ${Object.keys(def.params).join(", ") || "keine"}`, 400);
  for (const k of def.required ?? []) if (isBlank(args[k])) throw new ApiWriteError(`${k} erforderlich`, 400);
  const a = Object.fromEntries(Object.entries(args).filter(([, v]) => !isBlank(v)).map(([k, v]) => [k, String(v)]));
  if (def.required?.includes("year") && !/^\d{4}$/.test(a.year)) throw new ApiWriteError("year: Jahr JJJJ erwartet", 400);
  const res = (await actAs(p, () => catchRedirect(() => def.run(new Request(`http://localhost/?${new URLSearchParams(a)}`), a, args)))) as Response;
  if (res.ok) return res;
  const text = await res.text();
  throw new ApiWriteError({ "Not found": "Nicht gefunden", Forbidden: "Keine Berechtigung für diese Rolle" }[text] ?? (text || "Datei nicht verfügbar"), res.status);
}

export function fileName(res: Response, fallback: string): string {
  const d = res.headers.get("content-disposition") ?? "";
  const utf = /filename\*=UTF-8''([^;]+)/i.exec(d)?.[1];
  return utf ? decodeURIComponent(utf) : (/filename="([^"]*)"/i.exec(d)?.[1] ?? fallback);
}

import "server-only";
import { letterPdf } from "@/server/letter-pdf";
import { prisma } from "@/lib/prisma";
import { letterRecipients, senderLines } from "@/server/letters";

/**
 * Zustimmungserklärung zum Mieterhöhungsverlangen (§ 558b BGB) als eigene Seite zum Zurückschicken:
 * Absender sind die Mieter, im Anschriftfeld steht die Verwaltung (passt in den Fensterumschlag).
 * Je Mieter eine Unterschriftszeile.
 */
export async function consentFormPdf(
  tenantId: string,
  o: { renterIds: string[]; names: string[]; unit: string; address: string; oldRent: string; newRent: string; effective: string; requestDate: string },
): Promise<Buffer> {
  // Anschriftfeld: nur Name und Postanschrift der Verwaltung (ohne Telefon/E-Mail)
  const t = await prisma.tenant.findUnique({ where: { id: tenantId }, select: { name: true, address: true } });
  const landlord = [t?.name ?? "", ...senderLines(t?.address).lines];
  const [first] = await letterRecipients(tenantId, o.renterIds.slice(0, 1));
  const own = first ? first.address.slice(1) : [];
  const line = "_______________________________________";
  const body = [
    `Mieterhöhungsverlangen vom ${o.requestDate} für ${o.unit}, ${o.address}`,
    `${o.names.length > 1 ? "Wir stimmen" : "Ich stimme"} der Erhöhung der Nettokaltmiete von ${o.oldRent} auf ${o.newRent} monatlich ab dem ${o.effective} zu.`,
    `\n\n${line}\nOrt, Datum`,
    ...o.names.map((n) => `\n\n${line}\nUnterschrift ${n}`),
  ].join("\n\n");
  return letterPdf({
    sender: { name: o.names.join(", "), lines: own, footer: null },
    recipient: landlord.slice(0, 4),
    place: "",
    date: "",
    subject: `Zustimmung zur Mieterhöhung – ${o.unit}`,
    body,
  });
}

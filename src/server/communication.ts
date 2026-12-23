import "server-only";
import { prisma } from "@/lib/prisma";
import { threadKey } from "@/lib/inbound";
import { fromInbound, fromOutbound } from "@/lib/mail-attachments";
import { addr, ownMailIdentity } from "@/lib/threads";

type Contact = { id: string; firstName: string | null; lastName: string; email: string | null };
const nameOf = (p: Contact) => [p.firstName, p.lastName].filter(Boolean).join(" ");

/** Verlauf mit einem oder mehreren Kontakten: E-Mails an und von ihnen (#39) und Briefe (#69), neueste zuerst. */
export async function communicationWith(tenantId: string, persons: Contact[]) {
  const mails = persons.filter((p): p is Contact & { email: string } => !!p.email);
  const own = await ownMailIdentity(tenantId);
  const like = (email: string) => ({ contains: email, mode: "insensitive" as const });
  const [outbound, inbound, letters] = await Promise.all([
    mails.length
      ? prisma.emailMessage.findMany({
          where: { tenantId, OR: mails.flatMap((p) => [{ toAddress: like(p.email) }, { cc: like(p.email) }]) },
          include: { attachments: { include: { document: { select: { id: true, name: true, mime: true } } } }, sentBy: { select: { name: true } } },
          orderBy: { createdAt: "desc" },
        })
      : [],
    mails.length
      ? prisma.inboundEmail.findMany({
          where: { tenantId, OR: mails.flatMap((p) => [{ personId: p.id }, { fromAddress: { equals: p.email, mode: "insensitive" as const } }]) },
          include: { attachments: true },
          orderBy: { receivedAt: "desc" },
        })
      : [],
    prisma.letter.findMany({
      where: { tenantId, personId: { in: persons.map((p) => p.id) } },
      select: { id: true, subject: true, status: true, sentAt: true, createdAt: true, documentId: true },
    }),
  ]);
  // Von/An immer als „Name <Adresse>“ (#44)
  const byMail = (a: string) => mails.find((p) => p.email.toLowerCase() === a.trim().toLowerCase());
  const toLabel = (to: string) => {
    const p = byMail(to);
    return p ? addr(nameOf(p), p.email) : to;
  };
  return [
    ...letters.map((l) => ({ dir: "letter" as const, id: l.id, date: l.sentAt ?? l.createdAt, subject: l.subject, status: l.status as string, documentId: l.documentId })),
    ...outbound.map((m) => ({
      dir: "out" as const, id: m.id, date: m.sentAt ?? m.createdAt, subject: m.subject, status: m.status as string | null, personId: null as string | null,
      thread: threadKey(m), sender: m.sentBy?.name ?? null, from: own.from, toAddress: toLabel(m.toAddress), cc: m.cc, body: m.body, html: m.html,
      attachments: m.attachments.map(fromOutbound),
    })),
    ...inbound.map((m) => {
      const p = persons.find((x) => x.id === m.personId) ?? byMail(m.fromAddress) ?? persons[0];
      const who = m.fromName || nameOf(p);
      return {
        dir: "in" as const, id: m.id, date: m.receivedAt, subject: m.subject ?? "(ohne Betreff)", status: null, personId: p.id as string | null,
        thread: threadKey(m), sender: who, from: addr(who, m.fromAddress), toAddress: own.inbox, cc: null, body: m.body, html: null,
        attachments: m.attachments.map(fromInbound),
      };
    }),
  ].sort((a, b) => b.date.getTime() - a.date.getTime());
}
export type CommunicationItem = Awaited<ReturnType<typeof communicationWith>>[number];

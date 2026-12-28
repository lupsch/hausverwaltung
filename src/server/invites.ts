import "server-only";
import { createHash, randomBytes } from "crypto";
import bcrypt from "bcryptjs";
import { headers } from "next/headers";
import { getTranslations } from "next-intl/server";
import type { UserTokenPurpose } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { isMailerConfigured, sendMail } from "@/lib/adapters/mailer";
import { smtpConfig } from "@/server/outbox";

// Einladung ins Portal und „Passwort vergessen“: Einmal-Link, nur der Hash liegt in der Datenbank.

export const TOKEN_DAYS: Record<UserTokenPurpose, number> = { INVITE: 14, RESET: 1 / 12 }; // Einladung 14 Tage, Zurücksetzen 2 Stunden

export const hashToken = (raw: string) => createHash("sha256").update(raw).digest("hex");

/** Basis-URL für Links in Mails: APP_URL, sonst aus der Anfrage. */
export async function appBaseUrl(): Promise<string> {
  const env = process.env.APP_URL?.replace(/\/$/, "");
  if (env) return env;
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  return `${proto}://${host}`;
}

/** Neuer Link; frühere offene Links desselben Zwecks verfallen. Liefert den Klartext-Token. */
export async function issueToken(userId: string, purpose: UserTokenPurpose, now = new Date()): Promise<string> {
  const raw = randomBytes(32).toString("base64url");
  await prisma.$transaction([
    prisma.userToken.deleteMany({ where: { userId, purpose, usedAt: null } }),
    prisma.userToken.create({
      data: { userId, purpose, tokenHash: hashToken(raw), expiresAt: new Date(now.getTime() + TOKEN_DAYS[purpose] * 86_400_000) },
    }),
  ]);
  return raw;
}

/** Gültiger, unbenutzter Link oder null. */
export async function findToken(raw: string, now = new Date()) {
  if (!raw) return null;
  const tk = await prisma.userToken.findUnique({
    where: { tokenHash: hashToken(raw) },
    include: { user: { select: { id: true, email: true, name: true, locale: true, tenantId: true } } },
  });
  if (!tk || tk.usedAt || tk.expiresAt <= now) return null;
  return tk;
}

/** Link erzeugen und per Mail schicken, wenn SMTP eingerichtet ist. Ohne Mail bleibt der Link zum Weitergeben. */
export type LoginLinkResult = { link: string; sent: boolean; error?: string; to: string; subject: string; body: string };

export async function sendLoginLink(userId: string, purpose: UserTokenPurpose): Promise<LoginLinkResult> {
  const user = await prisma.user.findUniqueOrThrow({
    where: { id: userId },
    select: { id: true, email: true, name: true, locale: true, tenantId: true, tenant: { select: { name: true } } },
  });
  const raw = await issueToken(user.id, purpose);
  const link = `${await appBaseUrl()}/${user.locale}/password/${raw}`;
  const t = await getTranslations({ locale: user.locale, namespace: "invite" });
  const key = purpose === "INVITE" ? "mailInvite" : "mailReset";
  const mail = {
    to: user.email,
    subject: t(`${key}Subject`, { tenant: user.tenant.name }),
    body: t(`${key}Body`, { name: user.name, tenant: user.tenant.name, link, days: TOKEN_DAYS.INVITE }),
  };
  const cfg = await smtpConfig(user.tenantId);
  // ohne Mailserver: Mail nur als Vorschau zurückgeben
  if (!isMailerConfigured(cfg)) return { link, sent: false, ...mail };
  try {
    await sendMail(mail, cfg);
    return { link, sent: true, ...mail };
  } catch (e) {
    return { link, sent: false, error: e instanceof Error ? e.message : String(e), ...mail };
  }
}

/** Passwort, das niemand kennt: Konto ist erst nach Einladung nutzbar. */
export const unusablePasswordHash = () => bcrypt.hash(randomBytes(32).toString("base64url"), 10);

/**
 * Portal-Zugänge für Mieter anlegen und einladen. Übersprungen werden Personen ohne E-Mail,
 * mit schon verknüpftem Benutzer oder mit bereits vergebener E-Mail.
 */
export async function invitePersons(tenantId: string, personIds: string[]) {
  const persons = await prisma.person.findMany({
    where: { id: { in: personIds }, tenantId },
    select: { id: true, firstName: true, lastName: true, email: true, users: { select: { id: true } } },
  });
  const tenant = await prisma.tenant.findUnique({ where: { id: tenantId }, select: { users: { select: { locale: true }, take: 1, orderBy: { createdAt: "asc" } } } });
  const locale = tenant?.users[0]?.locale ?? "de";
  const out = { invited: 0, skipped: 0 };
  for (const p of persons) {
    const email = p.email?.trim().toLowerCase();
    if (!email || p.users.length || (await prisma.user.findUnique({ where: { email }, select: { id: true } }))) {
      out.skipped++;
      continue;
    }
    const u = await prisma.user.create({
      data: { tenantId, email, name: [p.firstName, p.lastName].filter(Boolean).join(" "), role: "MIETER", personId: p.id, locale, passwordHash: await unusablePasswordHash() },
      select: { id: true },
    });
    await sendLoginLink(u.id, "INVITE");
    out.invited++;
  }
  return out;
}

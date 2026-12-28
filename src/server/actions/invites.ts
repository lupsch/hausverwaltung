"use server";

import bcrypt from "bcryptjs";
import { headers } from "next/headers";
import { prisma } from "@/lib/prisma";
import { requireRole, assignableRoles } from "@/lib/rbac";
import { audit } from "@/lib/audit";
import { MIN_PASSWORD_LENGTH, passwordTooShort } from "@/lib/password";
import { clientIp, loginBlocked, recordLoginAttempt } from "@/lib/login-limit";
import { findToken, sendLoginLink } from "@/server/invites";

export type InviteState = { ok?: boolean; error?: string; link?: string; sent?: boolean; mail?: { to: string; subject: string; body: string } };

/** Einladung (erneut) senden; ohne Mail kommt der Link zum Kopieren zurück. */
export async function resendInvite(_p: InviteState, fd: FormData): Promise<InviteState> {
  const actor = await requireRole(["VERWALTER"]);
  const id = String(fd.get("id") ?? "");
  const target = await prisma.user.findFirst({ where: { id, tenantId: actor.tenantId }, select: { id: true, role: true, name: true } });
  if (!target || (target.id !== actor.id && !assignableRoles(actor.role).includes(target.role))) return { error: "Benutzer nicht gefunden." };
  const r = await sendLoginLink(target.id, "INVITE");
  await audit(actor, "UPDATE", "User", target.id, `Einladung ${r.sent ? "gesendet" : "erzeugt"}: ${target.name}`);
  return { ok: true, link: r.link, sent: r.sent, error: r.error, mail: r.sent ? undefined : { to: r.to, subject: r.subject, body: r.body } };
}

/** „Passwort vergessen“: antwortet immer gleich, damit sich nicht prüfen lässt, welche Adressen es gibt. */
export async function requestPasswordReset(_p: InviteState, fd: FormData): Promise<InviteState> {
  const email = String(fd.get("email") ?? "").trim().toLowerCase();
  if (!email) return { error: "E-Mail fehlt" };
  const ip = clientIp(await headers());
  if (loginBlocked(email, ip)) return { ok: true };
  recordLoginAttempt(email, ip);
  const user = await prisma.user.findUnique({ where: { email }, select: { id: true } });
  if (user) await sendLoginLink(user.id, "RESET").catch(() => null);
  return { ok: true };
}

/** Passwort über einen Einladungs- oder Zurücksetzen-Link setzen. */
export async function setPasswordWithToken(_p: InviteState, fd: FormData): Promise<InviteState> {
  const raw = String(fd.get("token") ?? "");
  const password = String(fd.get("password") ?? "");
  if (passwordTooShort(password)) return { error: `Passwort zu kurz (min. ${MIN_PASSWORD_LENGTH} Zeichen).` };
  if (password !== String(fd.get("password2") ?? "")) return { error: "Passwörter stimmen nicht überein." };
  const tk = await findToken(raw);
  if (!tk) return { error: "Link ungültig oder abgelaufen." };
  const passwordHash = await bcrypt.hash(password, 10);
  // nur einmal verwendbar: Token im selben Schritt verbrauchen
  const used = await prisma.userToken.updateMany({ where: { id: tk.id, usedAt: null }, data: { usedAt: new Date() } });
  if (!used.count) return { error: "Link ungültig oder abgelaufen." };
  await prisma.user.update({ where: { id: tk.userId }, data: { passwordHash } });
  await prisma.userToken.deleteMany({ where: { userId: tk.userId, usedAt: null } });
  await audit({ id: tk.user.id, tenantId: tk.user.tenantId, name: tk.user.name } as Parameters<typeof audit>[0], "UPDATE", "User", tk.userId, tk.purpose === "INVITE" ? "Einladung angenommen" : "Passwort über Link zurückgesetzt");
  return { ok: true };
}

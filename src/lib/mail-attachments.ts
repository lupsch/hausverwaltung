// Einheitliche Form für Mail-Anhänge (ein- wie ausgehend, #52). Eingehende
// Anhänge liegen zunächst nur an der Mail (documentId null) und werden erst per
// Klick als Dokument übernommen; ausgehende Anhänge sind immer Dokumente.

export type MailAttachment = { id: string; name: string; mime: string; documentId: string | null };

export function fromInbound(a: { id: string; name: string; mime: string; documentId: string | null }): MailAttachment {
  return { id: a.id, name: a.name, mime: a.mime, documentId: a.documentId };
}

export function fromOutbound(a: { name?: string | null; document: { id: string; name: string; mime: string } }): MailAttachment {
  return { id: a.document.id, name: a.name || a.document.name, mime: a.document.mime, documentId: a.document.id };
}

/**
 * Eigene Dateinamen für Mail-Anhänge (Formularfeld `attachName.<Dokument-ID>`). Nur abweichende Namen;
 * fehlt die Endung, wird die des Dokuments angehängt.
 */
export function attachmentNames(fd: FormData, docs: { id: string; name: string }[]): Map<string, string> {
  const out = new Map<string, string>();
  for (const d of docs) {
    let name = String(fd.get(`attachName.${d.id}`) ?? "").trim().replace(/[\\/:*?"<>|\r\n]+/g, " ").trim().slice(0, 200);
    if (!name || name === d.name) continue;
    const ext = /\.[A-Za-z0-9]{1,8}$/.exec(d.name)?.[0];
    if (ext && !name.toLowerCase().endsWith(ext.toLowerCase())) name += ext;
    if (name !== d.name) out.set(d.id, name);
  }
  return out;
}

/** Download-URL: übernommene Anhänge über das Dokument, sonst über den Anhang selbst. */
export function attachmentUrl(a: MailAttachment): string {
  return a.documentId ? `/api/documents/${a.documentId}` : `/api/inbound-attachments/${a.id}`;
}

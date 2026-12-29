import { describe, expect, it } from "vitest";
import { attachmentNames, fromOutbound } from "./mail-attachments";

const docs = [
  { id: "a", name: "Scan 0815.pdf" },
  { id: "b", name: "Hausordnung.pdf" },
  { id: "c", name: "Notiz" },
];
const form = (o: Record<string, string>) => {
  const fd = new FormData();
  for (const [k, v] of Object.entries(o)) fd.set(k, v);
  return fd;
};

describe("Dateinamen für Mail-Anhänge", () => {
  it("nur geänderte Namen, Endung wird ergänzt", () => {
    const m = attachmentNames(form({ "attachName.a": "Unterlagen Beispiel", "attachName.b": "Hausordnung.pdf", "attachName.c": "Notiz neu" }), docs);
    expect([...m]).toEqual([["a", "Unterlagen Beispiel.pdf"], ["c", "Notiz neu"]]);
  });

  it("leer oder nur Endung geändert in Großschreibung bleibt", () => {
    const m = attachmentNames(form({ "attachName.a": "  ", "attachName.b": "Hausordnung.PDF" }), docs);
    expect([...m]).toEqual([["b", "Hausordnung.PDF"]]);
  });

  it("unzulässige Zeichen werden ersetzt", () => {
    expect(attachmentNames(form({ "attachName.a": "a/b:c" }), docs).get("a")).toBe("a b c.pdf");
  });

  it("Anzeige nutzt den eigenen Namen", () => {
    expect(fromOutbound({ name: "Neu.pdf", document: { id: "a", name: "Scan.pdf", mime: "application/pdf" } }).name).toBe("Neu.pdf");
    expect(fromOutbound({ name: null, document: { id: "a", name: "Scan.pdf", mime: "application/pdf" } }).name).toBe("Scan.pdf");
  });
});

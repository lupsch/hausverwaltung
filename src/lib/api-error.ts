/** Vom Datenmodell abgelehnte Werte (zu groß, doppelt, unzulässige Zeichen) als verständlicher Fehler statt 500. */
export function toApiError(e: unknown): ApiWriteError | null {
  if (e instanceof ApiWriteError) return e;
  const { name, code, message } = (e ?? {}) as { name?: string; code?: string; message?: string };
  if (code === "P2002") return new ApiWriteError("Diesen Eintrag gibt es schon", 409);
  if (code === "P2003") return new ApiWriteError("Verknüpfter Datensatz fehlt oder wird noch verwendet", 409);
  if (code === "P2025") return new ApiWriteError("Nicht gefunden", 404);
  if (["P2000", "P2020", "P2033"].includes(code ?? "") || /numeric field overflow|out of range|invalid byte sequence/i.test((name?.startsWith("PrismaClient") && message) || ""))
    return new ApiWriteError("Wert zu groß oder mit unzulässigen Zeichen", 400);
  if (name === "PrismaClientValidationError") return new ApiWriteError("Ungültiger Wert", 400);
  return null;
}

/** Fehler von REST/MCP mit HTTP-Status; die Meldung geht an den Aufrufer. */
export class ApiWriteError extends Error {
  constructor(
    message: string,
    readonly status = 400,
  ) {
    super(message);
  }
}

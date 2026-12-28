-- Gespeicherte Checklisten-Vorlagen an den neuen Standard anpassen, nur wo der Text noch der alte Standard ist:
-- „Sollstellungen stoppen …“ passiert mit dem Vertragsende von selbst → Punkt „Lastschriftmandat beenden“;
-- „Vormieter vormerken“ entfällt, die Abrechnung teilt ohnehin nach Vertragszeiträumen.
UPDATE "Property" p
SET "changeChecklist" = COALESCE((
  SELECT jsonb_agg(
    CASE WHEN x.e->>'key' = 'stopCharges' AND x.e->>'title' IN (
           'Sollstellungen nach Vertragsende stoppen, Lastschriftmandat beenden',
           'Stop charges after lease end, end direct debit mandate',
           'Encerrar cobranças e débito automático')
         THEN x.e || jsonb_build_object('key', 'endMandate', 'title', 'Lastschriftmandat des Vormieters beenden')
         ELSE x.e END
    ORDER BY x.ord)
  FROM jsonb_array_elements(p."changeChecklist") WITH ORDINALITY AS x(e, ord)
  WHERE NOT (x.e->>'key' = 'statementNote' AND x.e->>'title' IN (
           'Vormieter für die nächste Betriebskostenabrechnung vormerken',
           'Note previous tenant for next service charge statement',
           'Anotar inquilino anterior para a próxima prestação de contas'))
), '[]'::jsonb)
WHERE jsonb_typeof(p."changeChecklist") = 'array';

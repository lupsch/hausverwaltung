-- Eigene ortsübliche Vergleichsmiete je Einheit (statt Mietspiegel), mit Quelle und Stichtag
ALTER TABLE "Unit" ADD COLUMN "compRentSqm" DECIMAL(8,2),
ADD COLUMN "compRentSource" TEXT,
ADD COLUMN "compRentDate" TIMESTAMP(3);

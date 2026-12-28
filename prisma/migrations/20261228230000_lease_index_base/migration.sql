-- Indexmiete: Basisindex am Vertrag
ALTER TABLE "Lease" ADD COLUMN "indexBase" DECIMAL(8,2),
ADD COLUMN "indexBaseDate" TIMESTAMP(3);

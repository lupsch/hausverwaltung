-- Objekt mit mehreren Häusern: eigene Anschrift, Baujahr und Ausstattung je Gebäude; Gebäude an Vorgängen (leer = ganzes Objekt)
ALTER TABLE "Building" ADD COLUMN "street" TEXT,
ADD COLUMN "zip" TEXT,
ADD COLUMN "city" TEXT,
ADD COLUMN "buildYear" INTEGER,
ADD COLUMN "features" JSONB NOT NULL DEFAULT '{}';

ALTER TABLE "Insurance" ADD COLUMN "buildingId" TEXT;
ALTER TABLE "Insurance" ADD CONSTRAINT "Insurance_buildingId_fkey" FOREIGN KEY ("buildingId") REFERENCES "Building"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "ExpenseRule" ADD COLUMN "buildingId" TEXT;
ALTER TABLE "ExpenseRule" ADD CONSTRAINT "ExpenseRule_buildingId_fkey" FOREIGN KEY ("buildingId") REFERENCES "Building"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "Contract" ADD COLUMN "buildingId" TEXT;
ALTER TABLE "Contract" ADD CONSTRAINT "Contract_buildingId_fkey" FOREIGN KEY ("buildingId") REFERENCES "Building"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "MaintenanceContract" ADD COLUMN "buildingId" TEXT;
ALTER TABLE "MaintenanceContract" ADD CONSTRAINT "MaintenanceContract_buildingId_fkey" FOREIGN KEY ("buildingId") REFERENCES "Building"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "Ticket" ADD COLUMN "buildingId" TEXT;
ALTER TABLE "Ticket" ADD CONSTRAINT "Ticket_buildingId_fkey" FOREIGN KEY ("buildingId") REFERENCES "Building"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "UnitMeasure" ADD COLUMN "buildingId" TEXT;
ALTER TABLE "UnitMeasure" ADD CONSTRAINT "UnitMeasure_buildingId_fkey" FOREIGN KEY ("buildingId") REFERENCES "Building"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "Document" ADD COLUMN "buildingId" TEXT;
ALTER TABLE "Document" ADD CONSTRAINT "Document_buildingId_fkey" FOREIGN KEY ("buildingId") REFERENCES "Building"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "Appointment" ADD COLUMN "buildingId" TEXT;
ALTER TABLE "Appointment" ADD CONSTRAINT "Appointment_buildingId_fkey" FOREIGN KEY ("buildingId") REFERENCES "Building"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "Note" ADD COLUMN "buildingId" TEXT;
ALTER TABLE "Note" ADD CONSTRAINT "Note_buildingId_fkey" FOREIGN KEY ("buildingId") REFERENCES "Building"("id") ON DELETE SET NULL ON UPDATE CASCADE;

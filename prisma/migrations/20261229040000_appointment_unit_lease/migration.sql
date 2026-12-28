-- Termine: Verknüpfung mit Einheit und Mietvertrag
ALTER TABLE "Appointment" ADD COLUMN "unitId" TEXT,
ADD COLUMN "leaseId" TEXT;

ALTER TABLE "Appointment" ADD CONSTRAINT "Appointment_unitId_fkey" FOREIGN KEY ("unitId") REFERENCES "Unit"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Appointment" ADD CONSTRAINT "Appointment_leaseId_fkey" FOREIGN KEY ("leaseId") REFERENCES "Lease"("id") ON DELETE SET NULL ON UPDATE CASCADE;

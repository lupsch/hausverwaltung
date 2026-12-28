-- Mietpreisbremse gehört ans Objekt (Gebiet der Landesverordnung), nicht an den einzelnen Mieterwechsel
ALTER TABLE "Property" ADD COLUMN "rentBrake" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "rentBrakeUntil" TIMESTAMP(3);

-- bisherige Angaben übernehmen: Objekte mit einem Mieterwechsel „Mietpreisbremse gilt“
UPDATE "Property" p SET "rentBrake" = true
WHERE EXISTS (
  SELECT 1 FROM "TenantChange" c JOIN "Unit" u ON u."id" = c."unitId" JOIN "Building" b ON b."id" = u."buildingId"
  WHERE b."propertyId" = p."id" AND c."newRentBrake" = true
);

ALTER TABLE "TenantChange" DROP COLUMN "newRentBrake";

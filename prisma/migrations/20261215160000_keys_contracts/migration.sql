-- CreateEnum
CREATE TYPE "S35aKind" AS ENUM ('DIENSTLEISTUNG', 'HANDWERKER');

-- CreateEnum
CREATE TYPE "ContractKind" AS ENUM ('VERSORGUNG', 'DIENSTLEISTUNG', 'WARTUNG', 'VERSICHERUNG', 'DARLEHEN', 'SONSTIGES');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "AllocationMethodDb" ADD VALUE 'HEATING_AREA';
ALTER TYPE "AllocationMethodDb" ADD VALUE 'ROOMS';
ALTER TYPE "AllocationMethodDb" ADD VALUE 'KEY';

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "dashboardTiles" JSONB;

-- AlterTable
ALTER TABLE "Unit" ADD COLUMN     "heatingArea" DECIMAL(10,2);

-- AlterTable
ALTER TABLE "LeaseOccupancy" ADD COLUMN     "note" TEXT;

-- AlterTable
ALTER TABLE "Note" ADD COLUMN     "contractId" TEXT;

-- AlterTable
ALTER TABLE "Payment" ADD COLUMN     "autoAssigned" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "contractId" TEXT,
ADD COLUMN     "expectedAmount" DECIMAL(12,2);

-- AlterTable
ALTER TABLE "Document" ADD COLUMN     "contractId" TEXT;

-- AlterTable
ALTER TABLE "CostEntry" ADD COLUMN     "key2Id" TEXT,
ADD COLUMN     "keyId" TEXT,
ADD COLUMN     "method2" "AllocationMethodDb",
ADD COLUMN     "s35aAmount" DECIMAL(12,2),
ADD COLUMN     "s35aKind" "S35aKind",
ADD COLUMN     "share1Pct" INTEGER;

-- AlterTable
ALTER TABLE "ExpenseRule" ADD COLUMN     "contractId" TEXT,
ADD COLUMN     "key2Id" TEXT,
ADD COLUMN     "keyFromAccount" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "keyId" TEXT,
ADD COLUMN     "method2" "AllocationMethodDb",
ADD COLUMN     "share1Pct" INTEGER,
ADD COLUMN     "tolerancePct" INTEGER;

-- AlterTable
ALTER TABLE "CostAccount" ADD COLUMN     "method2" "AllocationMethodDb",
ADD COLUMN     "s35aKind" "S35aKind",
ADD COLUMN     "s35aPct" INTEGER,
ADD COLUMN     "share1Pct" INTEGER;

-- CreateTable
CREATE TABLE "AllocationKey" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "propertyId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "unitLabel" TEXT,
    "decimals" INTEGER NOT NULL DEFAULT 2,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AllocationKey_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AllocationKeyValue" (
    "id" TEXT NOT NULL,
    "keyId" TEXT NOT NULL,
    "unitId" TEXT NOT NULL,
    "validFrom" TIMESTAMP(3) NOT NULL,
    "value" DECIMAL(14,3) NOT NULL,
    "note" TEXT,

    CONSTRAINT "AllocationKeyValue_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PropertyKeySetting" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "propertyId" TEXT NOT NULL,
    "choice" TEXT NOT NULL,
    "method" "AllocationMethodDb" NOT NULL,
    "keyId" TEXT,
    "method2" "AllocationMethodDb",
    "key2Id" TEXT,
    "share1Pct" INTEGER,

    CONSTRAINT "PropertyKeySetting_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LeaseResident" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "leaseId" TEXT NOT NULL,
    "personId" TEXT,
    "name" TEXT,
    "moveIn" TIMESTAMP(3),
    "moveOut" TIMESTAMP(3),
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LeaseResident_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RentReduction" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "leaseId" TEXT NOT NULL,
    "from" TIMESTAMP(3) NOT NULL,
    "to" TIMESTAMP(3),
    "pct" DECIMAL(5,2),
    "amount" DECIMAL(10,2),
    "warm" BOOLEAN NOT NULL DEFAULT true,
    "reason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RentReduction_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Contract" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "propertyId" TEXT,
    "kind" "ContractKind" NOT NULL DEFAULT 'DIENSTLEISTUNG',
    "name" TEXT NOT NULL,
    "contractorId" TEXT,
    "customerNo" TEXT,
    "contractNo" TEXT,
    "iban" TEXT,
    "amount" DECIMAL(12,2),
    "interval" INTEGER,
    "startDate" TIMESTAMP(3),
    "endDate" TIMESTAMP(3),
    "noticeMonths" INTEGER,
    "accountChoice" TEXT,
    "note" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Contract_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CostTypeSetting" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "type" "CostType" NOT NULL,
    "number" INTEGER,
    "umlagefaehig" BOOLEAN,
    "method" "AllocationMethodDb",
    "method2" "AllocationMethodDb",
    "share1Pct" INTEGER,
    "s35aKind" "S35aKind",
    "s35aPct" INTEGER,

    CONSTRAINT "CostTypeSetting_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AllocationKey_tenantId_idx" ON "AllocationKey"("tenantId");

-- CreateIndex
CREATE UNIQUE INDEX "AllocationKey_propertyId_name_key" ON "AllocationKey"("propertyId", "name");

-- CreateIndex
CREATE UNIQUE INDEX "AllocationKeyValue_keyId_unitId_validFrom_key" ON "AllocationKeyValue"("keyId", "unitId", "validFrom");

-- CreateIndex
CREATE INDEX "PropertyKeySetting_tenantId_idx" ON "PropertyKeySetting"("tenantId");

-- CreateIndex
CREATE UNIQUE INDEX "PropertyKeySetting_propertyId_choice_key" ON "PropertyKeySetting"("propertyId", "choice");

-- CreateIndex
CREATE INDEX "LeaseResident_tenantId_idx" ON "LeaseResident"("tenantId");

-- CreateIndex
CREATE INDEX "LeaseResident_leaseId_idx" ON "LeaseResident"("leaseId");

-- CreateIndex
CREATE INDEX "RentReduction_tenantId_idx" ON "RentReduction"("tenantId");

-- CreateIndex
CREATE INDEX "RentReduction_leaseId_idx" ON "RentReduction"("leaseId");

-- CreateIndex
CREATE INDEX "Contract_tenantId_idx" ON "Contract"("tenantId");

-- CreateIndex
CREATE INDEX "Contract_propertyId_idx" ON "Contract"("propertyId");

-- CreateIndex
CREATE UNIQUE INDEX "CostTypeSetting_tenantId_type_key" ON "CostTypeSetting"("tenantId", "type");

-- AddForeignKey
ALTER TABLE "Note" ADD CONSTRAINT "Note_contractId_fkey" FOREIGN KEY ("contractId") REFERENCES "Contract"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_contractId_fkey" FOREIGN KEY ("contractId") REFERENCES "Contract"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AllocationKey" ADD CONSTRAINT "AllocationKey_propertyId_fkey" FOREIGN KEY ("propertyId") REFERENCES "Property"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AllocationKeyValue" ADD CONSTRAINT "AllocationKeyValue_keyId_fkey" FOREIGN KEY ("keyId") REFERENCES "AllocationKey"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AllocationKeyValue" ADD CONSTRAINT "AllocationKeyValue_unitId_fkey" FOREIGN KEY ("unitId") REFERENCES "Unit"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PropertyKeySetting" ADD CONSTRAINT "PropertyKeySetting_propertyId_fkey" FOREIGN KEY ("propertyId") REFERENCES "Property"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PropertyKeySetting" ADD CONSTRAINT "PropertyKeySetting_keyId_fkey" FOREIGN KEY ("keyId") REFERENCES "AllocationKey"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PropertyKeySetting" ADD CONSTRAINT "PropertyKeySetting_key2Id_fkey" FOREIGN KEY ("key2Id") REFERENCES "AllocationKey"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LeaseResident" ADD CONSTRAINT "LeaseResident_leaseId_fkey" FOREIGN KEY ("leaseId") REFERENCES "Lease"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LeaseResident" ADD CONSTRAINT "LeaseResident_personId_fkey" FOREIGN KEY ("personId") REFERENCES "Person"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RentReduction" ADD CONSTRAINT "RentReduction_leaseId_fkey" FOREIGN KEY ("leaseId") REFERENCES "Lease"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Contract" ADD CONSTRAINT "Contract_propertyId_fkey" FOREIGN KEY ("propertyId") REFERENCES "Property"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Contract" ADD CONSTRAINT "Contract_contractorId_fkey" FOREIGN KEY ("contractorId") REFERENCES "Contractor"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Document" ADD CONSTRAINT "Document_contractId_fkey" FOREIGN KEY ("contractId") REFERENCES "Contract"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CostEntry" ADD CONSTRAINT "CostEntry_keyId_fkey" FOREIGN KEY ("keyId") REFERENCES "AllocationKey"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CostEntry" ADD CONSTRAINT "CostEntry_key2Id_fkey" FOREIGN KEY ("key2Id") REFERENCES "AllocationKey"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExpenseRule" ADD CONSTRAINT "ExpenseRule_keyId_fkey" FOREIGN KEY ("keyId") REFERENCES "AllocationKey"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExpenseRule" ADD CONSTRAINT "ExpenseRule_key2Id_fkey" FOREIGN KEY ("key2Id") REFERENCES "AllocationKey"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExpenseRule" ADD CONSTRAINT "ExpenseRule_contractId_fkey" FOREIGN KEY ("contractId") REFERENCES "Contract"("id") ON DELETE SET NULL ON UPDATE CASCADE;


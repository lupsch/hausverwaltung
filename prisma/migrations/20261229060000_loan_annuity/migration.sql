-- Kaufpreisrente als Finanzierung
CREATE TYPE "LoanKind" AS ENUM ('LOAN', 'ANNUITY');

ALTER TABLE "Loan" ADD COLUMN "kind" "LoanKind" NOT NULL DEFAULT 'LOAN',
ADD COLUMN "contractId" TEXT;

ALTER TABLE "Loan" ADD CONSTRAINT "Loan_contractId_fkey" FOREIGN KEY ("contractId") REFERENCES "Contract"("id") ON DELETE SET NULL ON UPDATE CASCADE;

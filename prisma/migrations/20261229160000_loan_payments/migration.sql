-- Darlehen: Zins und Tilgung aus den Bankumsätzen statt nur nach Formel
ALTER TABLE "Loan" ADD COLUMN "accountNo" TEXT,
ADD COLUMN "knownBalance" DECIMAL(14,2),
ADD COLUMN "knownBalanceDate" TIMESTAMP(3);

CREATE TABLE "LoanPayment" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "loanId" TEXT NOT NULL,
    "paymentId" TEXT NOT NULL,
    "date" TIMESTAMP(3) NOT NULL,
    "interest" DECIMAL(12,2) NOT NULL,
    "principal" DECIMAL(12,2) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LoanPayment_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "LoanPayment_paymentId_key" ON "LoanPayment"("paymentId");
CREATE INDEX "LoanPayment_tenantId_idx" ON "LoanPayment"("tenantId");
CREATE INDEX "LoanPayment_loanId_idx" ON "LoanPayment"("loanId");

ALTER TABLE "LoanPayment" ADD CONSTRAINT "LoanPayment_loanId_fkey" FOREIGN KEY ("loanId") REFERENCES "Loan"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "LoanPayment" ADD CONSTRAINT "LoanPayment_paymentId_fkey" FOREIGN KEY ("paymentId") REFERENCES "Payment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

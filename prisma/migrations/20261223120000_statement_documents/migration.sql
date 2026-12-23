-- AlterTable
ALTER TABLE "StatementRunLine" ADD COLUMN     "documentId" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "StatementRunLine_documentId_key" ON "StatementRunLine"("documentId");

-- AddForeignKey
ALTER TABLE "StatementRunLine" ADD CONSTRAINT "StatementRunLine_documentId_fkey" FOREIGN KEY ("documentId") REFERENCES "Document"("id") ON DELETE SET NULL ON UPDATE CASCADE;

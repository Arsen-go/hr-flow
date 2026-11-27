-- AlterTable
ALTER TABLE "ApplicationAnalysis" ADD COLUMN     "generation" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "ResumeExtraction" ADD COLUMN     "generation" INTEGER NOT NULL DEFAULT 0;

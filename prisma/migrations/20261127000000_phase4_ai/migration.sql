-- CreateEnum
CREATE TYPE "AIProcessingStatus" AS ENUM ('PENDING', 'PROCESSING', 'COMPLETED', 'FAILED');

-- CreateEnum
CREATE TYPE "ApplicationAnalysisStatus" AS ENUM ('PENDING', 'PROCESSING', 'COMPLETED', 'FAILED', 'OUTDATED');

-- AlterTable
ALTER TABLE "Company" ADD COLUMN     "aiExternalEnabled" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "ResumeExtraction" (
    "id" UUID NOT NULL,
    "companyId" UUID NOT NULL,
    "resumeId" UUID NOT NULL,
    "structuredData" JSONB,
    "status" "AIProcessingStatus" NOT NULL DEFAULT 'PENDING',
    "provider" TEXT NOT NULL,
    "model" TEXT NOT NULL,
    "promptVersion" TEXT NOT NULL,
    "errorMessage" TEXT,
    "processedAt" TIMESTAMPTZ(6),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "ResumeExtraction_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ApplicationAnalysis" (
    "id" UUID NOT NULL,
    "companyId" UUID NOT NULL,
    "applicationId" UUID NOT NULL,
    "requirementsHash" CHAR(64) NOT NULL,
    "requirementResults" JSONB,
    "professionalSummary" TEXT NOT NULL DEFAULT '',
    "relevantExperience" JSONB,
    "clarificationQuestions" JSONB,
    "interviewQuestions" JSONB,
    "status" "ApplicationAnalysisStatus" NOT NULL DEFAULT 'PENDING',
    "provider" TEXT NOT NULL,
    "model" TEXT NOT NULL,
    "promptVersion" TEXT NOT NULL,
    "errorMessage" TEXT,
    "processedAt" TIMESTAMPTZ(6),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "ApplicationAnalysis_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AIUsage" (
    "id" UUID NOT NULL,
    "companyId" UUID NOT NULL,
    "operationType" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "model" TEXT NOT NULL,
    "inputTokens" INTEGER NOT NULL,
    "outputTokens" INTEGER NOT NULL,
    "requestStatus" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AIUsage_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ResumeExtraction_resumeId_key" ON "ResumeExtraction"("resumeId");

-- CreateIndex
CREATE INDEX "ResumeExtraction_companyId_status_createdAt_idx" ON "ResumeExtraction"("companyId", "status", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "ResumeExtraction_resumeId_companyId_key" ON "ResumeExtraction"("resumeId", "companyId");

-- CreateIndex
CREATE UNIQUE INDEX "ApplicationAnalysis_applicationId_key" ON "ApplicationAnalysis"("applicationId");

-- CreateIndex
CREATE INDEX "ApplicationAnalysis_companyId_status_createdAt_idx" ON "ApplicationAnalysis"("companyId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "ApplicationAnalysis_companyId_requirementsHash_idx" ON "ApplicationAnalysis"("companyId", "requirementsHash");

-- CreateIndex
CREATE UNIQUE INDEX "ApplicationAnalysis_applicationId_companyId_key" ON "ApplicationAnalysis"("applicationId", "companyId");

-- CreateIndex
CREATE INDEX "AIUsage_companyId_createdAt_idx" ON "AIUsage"("companyId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "Application_id_companyId_key" ON "Application"("id", "companyId");

-- AddForeignKey
ALTER TABLE "ResumeExtraction" ADD CONSTRAINT "ResumeExtraction_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ResumeExtraction" ADD CONSTRAINT "ResumeExtraction_resumeId_companyId_fkey" FOREIGN KEY ("resumeId", "companyId") REFERENCES "Resume"("id", "companyId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ApplicationAnalysis" ADD CONSTRAINT "ApplicationAnalysis_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ApplicationAnalysis" ADD CONSTRAINT "ApplicationAnalysis_applicationId_companyId_fkey" FOREIGN KEY ("applicationId", "companyId") REFERENCES "Application"("id", "companyId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AIUsage" ADD CONSTRAINT "AIUsage_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

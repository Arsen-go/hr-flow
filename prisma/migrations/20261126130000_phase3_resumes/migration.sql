-- CreateEnum
CREATE TYPE "ResumeProcessingStatus" AS ENUM ('PENDING', 'PROCESSING', 'COMPLETED', 'FAILED');

-- CreateEnum
CREATE TYPE "ApplicationSource" AS ENUM ('MANUAL_UPLOAD', 'GMAIL');

-- CreateTable
CREATE TABLE "Candidate" (
    "id" UUID NOT NULL,
    "companyId" UUID NOT NULL,
    "fullName" TEXT,
    "email" TEXT,
    "phone" TEXT,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "Candidate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Resume" (
    "id" UUID NOT NULL,
    "companyId" UUID NOT NULL,
    "candidateId" UUID,
    "originalFileName" TEXT NOT NULL,
    "storageKey" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "fileSize" INTEGER NOT NULL,
    "fileHash" CHAR(64) NOT NULL,
    "extractedText" TEXT,
    "processingStatus" "ResumeProcessingStatus" NOT NULL DEFAULT 'PENDING',
    "processingError" TEXT,
    "processedAt" TIMESTAMPTZ(6),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "Resume_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Application" (
    "id" UUID NOT NULL,
    "companyId" UUID NOT NULL,
    "screeningProjectId" UUID NOT NULL,
    "candidateId" UUID,
    "resumeId" UUID NOT NULL,
    "source" "ApplicationSource" NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "Application_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Candidate_companyId_createdAt_idx" ON "Candidate"("companyId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "Candidate_id_companyId_key" ON "Candidate"("id", "companyId");

-- CreateIndex
CREATE UNIQUE INDEX "Resume_storageKey_key" ON "Resume"("storageKey");

-- CreateIndex
CREATE INDEX "Resume_companyId_processingStatus_createdAt_idx" ON "Resume"("companyId", "processingStatus", "createdAt");

-- CreateIndex
CREATE INDEX "Resume_candidateId_idx" ON "Resume"("candidateId");

-- CreateIndex
CREATE UNIQUE INDEX "Resume_id_companyId_key" ON "Resume"("id", "companyId");

-- CreateIndex
CREATE UNIQUE INDEX "Resume_companyId_fileHash_key" ON "Resume"("companyId", "fileHash");

-- CreateIndex
CREATE INDEX "Application_companyId_screeningProjectId_createdAt_idx" ON "Application"("companyId", "screeningProjectId", "createdAt");

-- CreateIndex
CREATE INDEX "Application_companyId_candidateId_idx" ON "Application"("companyId", "candidateId");

-- CreateIndex
CREATE INDEX "Application_companyId_resumeId_idx" ON "Application"("companyId", "resumeId");

-- CreateIndex
CREATE UNIQUE INDEX "Application_screeningProjectId_resumeId_key" ON "Application"("screeningProjectId", "resumeId");

-- CreateIndex
CREATE UNIQUE INDEX "ScreeningProject_id_companyId_key" ON "ScreeningProject"("id", "companyId");

-- AddForeignKey
ALTER TABLE "Candidate" ADD CONSTRAINT "Candidate_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Resume" ADD CONSTRAINT "Resume_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Resume" ADD CONSTRAINT "Resume_candidateId_companyId_fkey" FOREIGN KEY ("candidateId", "companyId") REFERENCES "Candidate"("id", "companyId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Application" ADD CONSTRAINT "Application_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Application" ADD CONSTRAINT "Application_screeningProjectId_companyId_fkey" FOREIGN KEY ("screeningProjectId", "companyId") REFERENCES "ScreeningProject"("id", "companyId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Application" ADD CONSTRAINT "Application_candidateId_companyId_fkey" FOREIGN KEY ("candidateId", "companyId") REFERENCES "Candidate"("id", "companyId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Application" ADD CONSTRAINT "Application_resumeId_companyId_fkey" FOREIGN KEY ("resumeId", "companyId") REFERENCES "Resume"("id", "companyId") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "Company" ADD COLUMN "autoAnalyzeIncoming" BOOLEAN NOT NULL DEFAULT false;

CREATE TYPE "GmailConnectionStatus" AS ENUM ('CONNECTED', 'REAUTH_REQUIRED', 'ERROR', 'DISCONNECTED');
CREATE TYPE "GmailSyncStatus" AS ENUM ('IDLE', 'SYNCING', 'FAILED');
CREATE TYPE "IncomingAssignmentStatus" AS ENUM ('PENDING', 'PROCESSING', 'AUTO_ASSIGNED', 'NEEDS_REVIEW', 'MANUALLY_ASSIGNED', 'FAILED', 'IGNORED');

CREATE TABLE "GmailConnection" (
    "id" UUID NOT NULL,
    "companyId" UUID NOT NULL,
    "email" TEXT NOT NULL,
    "encryptedAccessToken" TEXT,
    "encryptedRefreshToken" TEXT,
    "accessTokenExpiresAt" TIMESTAMPTZ(6),
    "status" "GmailConnectionStatus" NOT NULL DEFAULT 'CONNECTED',
    "syncStatus" "GmailSyncStatus" NOT NULL DEFAULT 'IDLE',
    "syncError" TEXT,
    "historyId" TEXT,
    "initialSyncDays" INTEGER NOT NULL DEFAULT 7,
    "syncIntervalMinutes" INTEGER NOT NULL DEFAULT 5,
    "lastSyncAttemptAt" TIMESTAMPTZ(6),
    "lastSuccessfulSyncAt" TIMESTAMPTZ(6),
    "syncLockUntil" TIMESTAMPTZ(6),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,
    CONSTRAINT "GmailConnection_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "IncomingEmail" (
    "id" UUID NOT NULL,
    "companyId" UUID NOT NULL,
    "connectionId" UUID NOT NULL,
    "gmailMessageId" TEXT NOT NULL,
    "sender" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "receivedAt" TIMESTAMPTZ(6) NOT NULL,
    "labelIds" JSONB NOT NULL DEFAULT '[]',
    "gmailHistoryId" TEXT,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "IncomingEmail_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "IncomingAttachment" (
    "id" UUID NOT NULL,
    "companyId" UUID NOT NULL,
    "emailId" UUID NOT NULL,
    "gmailPartId" TEXT NOT NULL,
    "originalFileName" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "fileSize" INTEGER NOT NULL DEFAULT 0,
    "resumeId" UUID,
    "projectId" UUID,
    "applicationId" UUID,
    "assignmentStatus" "IncomingAssignmentStatus" NOT NULL DEFAULT 'PENDING',
    "routingMethod" TEXT,
    "assignmentReason" TEXT,
    "matchedLabelIds" JSONB NOT NULL DEFAULT '[]',
    "processingError" TEXT,
    "manuallyAssignedAt" TIMESTAMPTZ(6),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,
    CONSTRAINT "IncomingAttachment_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ProjectRoutingRule" (
    "id" UUID NOT NULL,
    "companyId" UUID NOT NULL,
    "connectionId" UUID NOT NULL,
    "projectId" UUID NOT NULL,
    "labelId" TEXT NOT NULL,
    "labelName" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,
    CONSTRAINT "ProjectRoutingRule_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "GmailConnection_id_companyId_key" ON "GmailConnection"("id", "companyId");
CREATE UNIQUE INDEX "GmailConnection_companyId_email_key" ON "GmailConnection"("companyId", "email");
CREATE INDEX "GmailConnection_companyId_status_idx" ON "GmailConnection"("companyId", "status");
CREATE INDEX "GmailConnection_syncStatus_lastSyncAttemptAt_idx" ON "GmailConnection"("syncStatus", "lastSyncAttemptAt");

CREATE UNIQUE INDEX "IncomingEmail_connectionId_gmailMessageId_key" ON "IncomingEmail"("connectionId", "gmailMessageId");
CREATE UNIQUE INDEX "IncomingEmail_id_companyId_key" ON "IncomingEmail"("id", "companyId");
CREATE INDEX "IncomingEmail_companyId_receivedAt_idx" ON "IncomingEmail"("companyId", "receivedAt");

CREATE UNIQUE INDEX "IncomingAttachment_emailId_gmailPartId_key" ON "IncomingAttachment"("emailId", "gmailPartId");
CREATE UNIQUE INDEX "IncomingAttachment_id_companyId_key" ON "IncomingAttachment"("id", "companyId");
CREATE INDEX "IncomingAttachment_companyId_assignmentStatus_createdAt_idx" ON "IncomingAttachment"("companyId", "assignmentStatus", "createdAt");
CREATE INDEX "IncomingAttachment_companyId_projectId_createdAt_idx" ON "IncomingAttachment"("companyId", "projectId", "createdAt");
CREATE INDEX "IncomingAttachment_resumeId_idx" ON "IncomingAttachment"("resumeId");

CREATE UNIQUE INDEX "ProjectRoutingRule_connectionId_labelId_projectId_key" ON "ProjectRoutingRule"("connectionId", "labelId", "projectId");
CREATE INDEX "ProjectRoutingRule_companyId_connectionId_enabled_idx" ON "ProjectRoutingRule"("companyId", "connectionId", "enabled");
CREATE INDEX "ProjectRoutingRule_projectId_idx" ON "ProjectRoutingRule"("projectId");

ALTER TABLE "GmailConnection" ADD CONSTRAINT "GmailConnection_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "IncomingEmail" ADD CONSTRAINT "IncomingEmail_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "IncomingEmail" ADD CONSTRAINT "IncomingEmail_connectionId_companyId_fkey" FOREIGN KEY ("connectionId", "companyId") REFERENCES "GmailConnection"("id", "companyId") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "IncomingAttachment" ADD CONSTRAINT "IncomingAttachment_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "IncomingAttachment" ADD CONSTRAINT "IncomingAttachment_emailId_companyId_fkey" FOREIGN KEY ("emailId", "companyId") REFERENCES "IncomingEmail"("id", "companyId") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "IncomingAttachment" ADD CONSTRAINT "IncomingAttachment_resumeId_companyId_fkey" FOREIGN KEY ("resumeId", "companyId") REFERENCES "Resume"("id", "companyId") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "IncomingAttachment" ADD CONSTRAINT "IncomingAttachment_projectId_companyId_fkey" FOREIGN KEY ("projectId", "companyId") REFERENCES "ScreeningProject"("id", "companyId") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "IncomingAttachment" ADD CONSTRAINT "IncomingAttachment_applicationId_companyId_fkey" FOREIGN KEY ("applicationId", "companyId") REFERENCES "Application"("id", "companyId") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ProjectRoutingRule" ADD CONSTRAINT "ProjectRoutingRule_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ProjectRoutingRule" ADD CONSTRAINT "ProjectRoutingRule_connectionId_companyId_fkey" FOREIGN KEY ("connectionId", "companyId") REFERENCES "GmailConnection"("id", "companyId") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ProjectRoutingRule" ADD CONSTRAINT "ProjectRoutingRule_projectId_companyId_fkey" FOREIGN KEY ("projectId", "companyId") REFERENCES "ScreeningProject"("id", "companyId") ON DELETE CASCADE ON UPDATE CASCADE;

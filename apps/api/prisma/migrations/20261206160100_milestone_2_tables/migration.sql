-- CreateEnum
CREATE TYPE "ContactConfidence" AS ENUM ('PUBLICLY_LISTED', 'INFERRED', 'DOMAIN_VERIFIED', 'MAILBOX_VERIFIED', 'UNKNOWN');

-- AlterTable
ALTER TABLE "FounderContact" ADD COLUMN     "discoveryMethod" TEXT NOT NULL DEFAULT 'UNKNOWN',
ADD COLUMN     "domain" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "emailConfidence" "ContactConfidence" NOT NULL DEFAULT 'UNKNOWN',
ADD COLUMN     "mxValid" BOOLEAN,
ADD COLUMN     "verifiedAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "Startup" ADD COLUMN     "careersUrl" TEXT,
ADD COLUMN     "fundingInfo" TEXT,
ADD COLUMN     "lastVerifiedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "linkedinUrl" TEXT,
ADD COLUMN     "sourceUrls" TEXT[] DEFAULT ARRAY[]::TEXT[],
ALTER COLUMN "stage" SET DEFAULT 'UNKNOWN';

-- CreateIndex
CREATE INDEX "Founder_roleTitle_idx" ON "Founder"("roleTitle");

-- CreateIndex
CREATE UNIQUE INDEX "Founder_startupId_fullName_key" ON "Founder"("startupId", "fullName");

-- CreateIndex
CREATE INDEX "FounderContact_emailConfidence_idx" ON "FounderContact"("emailConfidence");

-- CreateIndex
CREATE UNIQUE INDEX "FounderExperience_founderId_organization_title_key" ON "FounderExperience"("founderId", "organization", "title");

-- CreateIndex
CREATE UNIQUE INDEX "FounderSource_founderId_url_key" ON "FounderSource"("founderId", "url");

-- CreateIndex
CREATE INDEX "Startup_name_idx" ON "Startup"("name");


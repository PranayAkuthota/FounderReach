-- CreateEnum
CREATE TYPE "DataConfidence" AS ENUM ('PUBLIC', 'INFERRED', 'VERIFIED', 'UNKNOWN');

-- CreateEnum
CREATE TYPE "EmailVerificationStatus" AS ENUM ('UNCHECKED', 'MX_VALID', 'MX_INVALID', 'PATTERN_INFERRED', 'VERIFIED', 'UNKNOWN');

-- CreateEnum
CREATE TYPE "StartupStage" AS ENUM ('PRE_SEED', 'SEED', 'SERIES_A', 'SERIES_B_PLUS', 'BOOTSTRAPPED');

-- CreateEnum
CREATE TYPE "OutreachStage" AS ENUM ('SAVED', 'DRAFTED', 'TEST_SENT', 'CONTACTED', 'REPLIED', 'MEETING_SCHEDULED', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "ActivityType" AS ENUM ('DRAFT_CREATED', 'DRAFT_EDITED', 'TEST_SENT', 'STATUS_UPDATED', 'NOTE_ADDED', 'EMAIL_VERIFIED');

-- CreateEnum
CREATE TYPE "EmailTone" AS ENUM ('CONCISE_BUILDER', 'PRODUCT_INSIGHT', 'INTERNSHIP_PITCH');

-- CreateTable
CREATE TABLE "User" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "fullName" TEXT NOT NULL,
    "testEmail" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CandidateProfile" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "phone" TEXT,
    "currentLocation" TEXT,
    "college" TEXT,
    "degree" TEXT,
    "graduationYear" INTEGER,
    "currentRole" TEXT,
    "yearsOfExperience" DOUBLE PRECISION,
    "headline" TEXT,
    "summary" TEXT,
    "education" JSONB NOT NULL DEFAULT '[]',
    "pastCompanies" JSONB NOT NULL DEFAULT '[]',
    "projects" JSONB NOT NULL DEFAULT '[]',
    "interests" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "targetRoles" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "preferredSectors" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "preferredStages" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "preferredLocations" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "linkedinUrl" TEXT,
    "githubUrl" TEXT,
    "portfolioUrl" TEXT,
    "completenessScore" INTEGER NOT NULL DEFAULT 0,
    "onboardingCompleted" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CandidateProfile_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Resume" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "fileSizeBytes" INTEGER NOT NULL,
    "rawText" TEXT NOT NULL,
    "extractedJson" JSONB NOT NULL,
    "extractionMethod" TEXT NOT NULL DEFAULT 'DETERMINISTIC',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Resume_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CandidateSkill" (
    "id" TEXT NOT NULL,
    "profileId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "normalizedName" TEXT NOT NULL,
    "category" TEXT NOT NULL DEFAULT 'GENERAL',
    "source" TEXT NOT NULL DEFAULT 'MANUAL',
    "proficiency" TEXT,

    CONSTRAINT "CandidateSkill_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Startup" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "domain" TEXT NOT NULL,
    "websiteUrl" TEXT NOT NULL,
    "tagline" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "sector" TEXT NOT NULL,
    "subSectors" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "stage" "StartupStage" NOT NULL,
    "hqCity" TEXT NOT NULL,
    "indiaPresence" TEXT NOT NULL,
    "foundedYear" INTEGER,
    "teamSizeRange" TEXT,
    "techStack" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "hiringRoles" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "whyWorkHere" TEXT NOT NULL,
    "sourceUrl" TEXT NOT NULL,
    "capturedAt" TIMESTAMP(3) NOT NULL,
    "confidence" "DataConfidence" NOT NULL DEFAULT 'PUBLIC',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Startup_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Founder" (
    "id" TEXT NOT NULL,
    "startupId" TEXT NOT NULL,
    "firstName" TEXT NOT NULL,
    "lastName" TEXT NOT NULL,
    "fullName" TEXT NOT NULL,
    "roleTitle" TEXT NOT NULL,
    "bioSummary" TEXT NOT NULL,
    "educationSummary" TEXT,
    "almaMaters" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "priorCompanies" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "expertiseTags" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "linkedinUrl" TEXT,
    "xUrl" TEXT,
    "githubUrl" TEXT,
    "personalSiteUrl" TEXT,
    "confidence" "DataConfidence" NOT NULL DEFAULT 'PUBLIC',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Founder_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FounderExperience" (
    "id" TEXT NOT NULL,
    "founderId" TEXT NOT NULL,
    "organization" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "startYear" INTEGER,
    "endYear" INTEGER,
    "isCurrent" BOOLEAN NOT NULL DEFAULT false,
    "highlights" TEXT,
    "confidence" "DataConfidence" NOT NULL DEFAULT 'PUBLIC',
    "sourceUrl" TEXT,

    CONSTRAINT "FounderExperience_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FounderSource" (
    "id" TEXT NOT NULL,
    "founderId" TEXT NOT NULL,
    "sourceType" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "capturedAt" TIMESTAMP(3) NOT NULL,
    "notes" TEXT,

    CONSTRAINT "FounderSource_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FounderContact" (
    "id" TEXT NOT NULL,
    "founderId" TEXT NOT NULL,
    "email" TEXT,
    "patternUsed" TEXT,
    "isPubliclyListed" BOOLEAN NOT NULL DEFAULT false,
    "sourceUrl" TEXT,
    "confidence" "DataConfidence" NOT NULL DEFAULT 'UNKNOWN',
    "verificationStatus" "EmailVerificationStatus" NOT NULL DEFAULT 'UNCHECKED',
    "isPrimary" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FounderContact_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ContactVerification" (
    "id" TEXT NOT NULL,
    "contactId" TEXT NOT NULL,
    "method" TEXT NOT NULL,
    "mxValid" BOOLEAN,
    "mxRecords" JSONB NOT NULL DEFAULT '[]',
    "mailProvider" TEXT,
    "isRoleAccount" BOOLEAN NOT NULL DEFAULT false,
    "notes" TEXT NOT NULL,
    "checkedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ContactVerification_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Match" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "founderId" TEXT NOT NULL,
    "score" INTEGER NOT NULL,
    "scoreBreakdown" JSONB NOT NULL,
    "reasons" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "sharedEvidence" JSONB NOT NULL DEFAULT '[]',
    "computedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Match_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EmailDraft" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "founderId" TEXT NOT NULL,
    "tone" "EmailTone" NOT NULL DEFAULT 'CONCISE_BUILDER',
    "subject" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "evidenceUsed" JSONB NOT NULL DEFAULT '[]',
    "generationMode" TEXT NOT NULL DEFAULT 'DETERMINISTIC',
    "isEdited" BOOLEAN NOT NULL DEFAULT false,
    "lastTestSentAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "EmailDraft_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OutreachCampaign" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "OutreachCampaign_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OutreachStatus" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "campaignId" TEXT NOT NULL,
    "founderId" TEXT NOT NULL,
    "stage" "OutreachStage" NOT NULL DEFAULT 'SAVED',
    "targetEmailPreview" TEXT,
    "notes" TEXT,
    "lastActionAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "nextFollowUpAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "OutreachStatus_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EmailActivity" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "outreachStatusId" TEXT,
    "draftId" TEXT,
    "founderId" TEXT NOT NULL,
    "type" "ActivityType" NOT NULL,
    "recipientEmail" TEXT,
    "transportMode" TEXT NOT NULL DEFAULT 'NONE',
    "metadata" JSONB NOT NULL DEFAULT '{}',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EmailActivity_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

-- CreateIndex
CREATE UNIQUE INDEX "CandidateProfile_userId_key" ON "CandidateProfile"("userId");

-- CreateIndex
CREATE INDEX "Resume_userId_createdAt_idx" ON "Resume"("userId", "createdAt" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "CandidateSkill_profileId_normalizedName_key" ON "CandidateSkill"("profileId", "normalizedName");

-- CreateIndex
CREATE UNIQUE INDEX "Startup_slug_key" ON "Startup"("slug");

-- CreateIndex
CREATE INDEX "Startup_sector_stage_idx" ON "Startup"("sector", "stage");

-- CreateIndex
CREATE INDEX "Startup_hqCity_idx" ON "Startup"("hqCity");

-- CreateIndex
CREATE INDEX "Founder_startupId_idx" ON "Founder"("startupId");

-- CreateIndex
CREATE INDEX "Founder_fullName_idx" ON "Founder"("fullName");

-- CreateIndex
CREATE INDEX "FounderExperience_founderId_idx" ON "FounderExperience"("founderId");

-- CreateIndex
CREATE INDEX "FounderSource_founderId_idx" ON "FounderSource"("founderId");

-- CreateIndex
CREATE INDEX "FounderContact_founderId_idx" ON "FounderContact"("founderId");

-- CreateIndex
CREATE UNIQUE INDEX "FounderContact_founderId_email_key" ON "FounderContact"("founderId", "email");

-- CreateIndex
CREATE INDEX "ContactVerification_contactId_checkedAt_idx" ON "ContactVerification"("contactId", "checkedAt" DESC);

-- CreateIndex
CREATE INDEX "Match_userId_score_idx" ON "Match"("userId", "score" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "Match_userId_founderId_key" ON "Match"("userId", "founderId");

-- CreateIndex
CREATE INDEX "EmailDraft_userId_founderId_idx" ON "EmailDraft"("userId", "founderId");

-- CreateIndex
CREATE INDEX "OutreachStatus_userId_stage_lastActionAt_idx" ON "OutreachStatus"("userId", "stage", "lastActionAt" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "OutreachStatus_userId_founderId_key" ON "OutreachStatus"("userId", "founderId");

-- CreateIndex
CREATE INDEX "EmailActivity_userId_createdAt_idx" ON "EmailActivity"("userId", "createdAt" DESC);

-- AddForeignKey
ALTER TABLE "CandidateProfile" ADD CONSTRAINT "CandidateProfile_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Resume" ADD CONSTRAINT "Resume_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CandidateSkill" ADD CONSTRAINT "CandidateSkill_profileId_fkey" FOREIGN KEY ("profileId") REFERENCES "CandidateProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Founder" ADD CONSTRAINT "Founder_startupId_fkey" FOREIGN KEY ("startupId") REFERENCES "Startup"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FounderExperience" ADD CONSTRAINT "FounderExperience_founderId_fkey" FOREIGN KEY ("founderId") REFERENCES "Founder"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FounderSource" ADD CONSTRAINT "FounderSource_founderId_fkey" FOREIGN KEY ("founderId") REFERENCES "Founder"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FounderContact" ADD CONSTRAINT "FounderContact_founderId_fkey" FOREIGN KEY ("founderId") REFERENCES "Founder"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ContactVerification" ADD CONSTRAINT "ContactVerification_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES "FounderContact"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Match" ADD CONSTRAINT "Match_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Match" ADD CONSTRAINT "Match_founderId_fkey" FOREIGN KEY ("founderId") REFERENCES "Founder"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EmailDraft" ADD CONSTRAINT "EmailDraft_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EmailDraft" ADD CONSTRAINT "EmailDraft_founderId_fkey" FOREIGN KEY ("founderId") REFERENCES "Founder"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OutreachCampaign" ADD CONSTRAINT "OutreachCampaign_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OutreachStatus" ADD CONSTRAINT "OutreachStatus_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OutreachStatus" ADD CONSTRAINT "OutreachStatus_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "OutreachCampaign"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OutreachStatus" ADD CONSTRAINT "OutreachStatus_founderId_fkey" FOREIGN KEY ("founderId") REFERENCES "Founder"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EmailActivity" ADD CONSTRAINT "EmailActivity_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EmailActivity" ADD CONSTRAINT "EmailActivity_outreachStatusId_fkey" FOREIGN KEY ("outreachStatusId") REFERENCES "OutreachStatus"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EmailActivity" ADD CONSTRAINT "EmailActivity_draftId_fkey" FOREIGN KEY ("draftId") REFERENCES "EmailDraft"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EmailActivity" ADD CONSTRAINT "EmailActivity_founderId_fkey" FOREIGN KEY ("founderId") REFERENCES "Founder"("id") ON DELETE CASCADE ON UPDATE CASCADE;

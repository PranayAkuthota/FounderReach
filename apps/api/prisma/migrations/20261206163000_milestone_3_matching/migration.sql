-- CreateEnum
CREATE TYPE "MatchCategory" AS ENUM ('STRONG_MATCH', 'GOOD_MATCH', 'POTENTIAL_MATCH', 'LOW_INFORMATION');

-- AlterTable
ALTER TABLE "Match" ADD COLUMN     "category" "MatchCategory" NOT NULL DEFAULT 'POTENTIAL_MATCH',
ADD COLUMN     "confidenceLevel" TEXT NOT NULL DEFAULT 'LOW',
ADD COLUMN     "confidenceScore" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "isSaved" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "missingInfo" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "savedAt" TIMESTAMP(3);

-- CreateIndex
CREATE INDEX "Match_userId_isSaved_score_idx" ON "Match"("userId", "isSaved", "score" DESC);

-- CreateIndex
CREATE INDEX "Match_userId_category_idx" ON "Match"("userId", "category");


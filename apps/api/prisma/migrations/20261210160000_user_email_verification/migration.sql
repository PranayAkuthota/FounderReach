-- AlterTable
ALTER TABLE "User"
ADD COLUMN "emailVerifiedAt" TIMESTAMP(3),
ADD COLUMN "emailVerifyTokenHash" TEXT,
ADD COLUMN "emailVerifyExpiresAt" TIMESTAMP(3);

-- CreateIndex
CREATE INDEX "User_emailVerifyTokenHash_idx" ON "User"("emailVerifyTokenHash");

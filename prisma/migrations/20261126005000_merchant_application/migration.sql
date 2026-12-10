CREATE TYPE "MerchantApplicationStatus" AS ENUM ('PENDING', 'APPROVED', 'DECLINED');
CREATE TABLE "MerchantApplication" (
  id TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "businessName" TEXT NOT NULL,
  status "MerchantApplicationStatus" NOT NULL DEFAULT 'PENDING',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "reviewedAt" TIMESTAMP(3),
  "reviewedBySubject" UUID,
  CONSTRAINT "MerchantApplication_pkey" PRIMARY KEY (id),
  CONSTRAINT "MerchantApplication_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"(id) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "MerchantApplication_review_status_check" CHECK (
    (status = 'PENDING' AND "reviewedAt" IS NULL AND "reviewedBySubject" IS NULL) OR
    (status <> 'PENDING' AND "reviewedAt" IS NOT NULL AND "reviewedBySubject" IS NOT NULL)
  )
);
CREATE UNIQUE INDEX "MerchantApplication_userId_key" ON "MerchantApplication"("userId");
CREATE INDEX "MerchantApplication_status_id_idx" ON "MerchantApplication"(status, id);
ALTER TABLE "MerchantApplication" ENABLE ROW LEVEL SECURITY;

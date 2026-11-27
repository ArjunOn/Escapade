CREATE TABLE "PsAiaConsumerQuota" (
    "consumerId" TEXT NOT NULL,
    "minute" TIMESTAMPTZ(3) NOT NULL,
    "requests" INTEGER NOT NULL,
    CONSTRAINT "PsAiaConsumerQuota_pkey" PRIMARY KEY ("consumerId"),
    CONSTRAINT "PsAiaConsumerQuota_requests" CHECK ("requests" BETWEEN 1 AND 30)
);
ALTER TABLE "PsAiaConsumerQuota" ENABLE ROW LEVEL SECURITY;

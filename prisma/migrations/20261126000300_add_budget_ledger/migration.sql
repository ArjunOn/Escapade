-- CreateTable
CREATE TABLE "BudgetPeriod" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "currency" CHAR(3) NOT NULL,
    "limitMinor" BIGINT NOT NULL,
    "startsAt" TIMESTAMPTZ(3) NOT NULL,
    "endsAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "BudgetPeriod_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BudgetCommitment" (
    "id" TEXT NOT NULL,
    "periodId" TEXT NOT NULL,
    "amountMinor" BIGINT NOT NULL,

    CONSTRAINT "BudgetCommitment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BudgetExpense" (
    "id" TEXT NOT NULL,
    "periodId" TEXT NOT NULL,
    "commitmentId" TEXT,
    "amountMinor" BIGINT NOT NULL,
    "occurredAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "BudgetExpense_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "BudgetPeriod_userId_startsAt_endsAt_currency_key" ON "BudgetPeriod"("userId", "startsAt", "endsAt", "currency");

-- CreateIndex
CREATE UNIQUE INDEX "BudgetCommitment_periodId_id_key" ON "BudgetCommitment"("periodId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "BudgetExpense_periodId_commitmentId_key" ON "BudgetExpense"("periodId", "commitmentId");

-- AddForeignKey
ALTER TABLE "BudgetPeriod" ADD CONSTRAINT "BudgetPeriod_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BudgetCommitment" ADD CONSTRAINT "BudgetCommitment_periodId_fkey" FOREIGN KEY ("periodId") REFERENCES "BudgetPeriod"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BudgetExpense" ADD CONSTRAINT "BudgetExpense_periodId_fkey" FOREIGN KEY ("periodId") REFERENCES "BudgetPeriod"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BudgetExpense" ADD CONSTRAINT "BudgetExpense_periodId_commitmentId_fkey" FOREIGN KEY ("periodId", "commitmentId") REFERENCES "BudgetCommitment"("periodId", "id") ON DELETE NO ACTION ON UPDATE CASCADE;

ALTER TABLE "BudgetPeriod"
    ADD CONSTRAINT "BudgetPeriod_valid_range" CHECK ("startsAt" < "endsAt"),
    ADD CONSTRAINT "BudgetPeriod_currency_code" CHECK ("currency" ~ '^[A-Z]{3}$'),
    ADD CONSTRAINT "BudgetPeriod_nonnegative_limit" CHECK ("limitMinor" >= 0);

ALTER TABLE "BudgetCommitment"
    ADD CONSTRAINT "BudgetCommitment_nonnegative_amount" CHECK ("amountMinor" >= 0);

ALTER TABLE "BudgetExpense"
    ADD CONSTRAINT "BudgetExpense_positive_amount" CHECK ("amountMinor" > 0);

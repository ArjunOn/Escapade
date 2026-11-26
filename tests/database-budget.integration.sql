INSERT INTO "BudgetPeriod" ("id", "userId", "currency", "limitMinor", "startsAt", "endsAt") VALUES
    ('budget-a', 'test-a', 'USD', 9007199254740999, '2026-12-01T00:00:00Z', '2026-12-08T00:00:00Z'),
    ('budget-b', 'test-b', 'EUR', 0, '2026-12-01T00:00:00Z', '2026-12-08T00:00:00Z');

INSERT INTO "BudgetCommitment" ("id", "periodId", "amountMinor") VALUES
    ('commitment-a', 'budget-a', 9007199254740998),
    ('commitment-b', 'budget-a', 1);

INSERT INTO "BudgetExpense" ("id", "periodId", "commitmentId", "amountMinor", "occurredAt")
VALUES ('expense-a', 'budget-a', 'commitment-a', 9007199254740997, '2026-12-02T00:00:00Z');

DO $check$
DECLARE
    balance bigint;
BEGIN
    BEGIN
        INSERT INTO "BudgetExpense" VALUES ('duplicate', 'budget-a', 'commitment-a', 1, '2026-12-03T00:00:00Z');
        RAISE EXCEPTION 'Duplicate settlement was accepted';
    EXCEPTION WHEN unique_violation THEN
        NULL;
    END;

    BEGIN
        INSERT INTO "BudgetExpense" VALUES ('foreign', 'budget-b', 'commitment-b', 1, '2026-12-03T00:00:00Z');
        RAISE EXCEPTION 'Cross-owner settlement was accepted';
    EXCEPTION WHEN foreign_key_violation THEN
        NULL;
    END;

    BEGIN
        INSERT INTO "BudgetExpense" VALUES ('negative', 'budget-a', NULL, -1, '2026-12-03T00:00:00Z');
        RAISE EXCEPTION 'Negative expense was accepted';
    EXCEPTION WHEN check_violation THEN
        NULL;
    END;

    SELECT "limitMinor" -
        (SELECT sum("amountMinor") FROM "BudgetExpense" WHERE "periodId" = 'budget-a') -
        (SELECT sum(c."amountMinor") FROM "BudgetCommitment" c
         WHERE c."periodId" = 'budget-a' AND NOT EXISTS (
             SELECT 1 FROM "BudgetExpense" e
             WHERE e."periodId" = c."periodId" AND e."commitmentId" = c."id"
         ))
    INTO balance
    FROM "BudgetPeriod" WHERE "id" = 'budget-a';

    IF balance IS DISTINCT FROM 1 THEN
        RAISE EXCEPTION 'Expected one minor unit remaining, found %', balance;
    END IF;
END;
$check$;

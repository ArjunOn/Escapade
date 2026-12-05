BEGIN;

CREATE ROLE escapade_report_fixture_client NOLOGIN NOSUPERUSER NOBYPASSRLS;
GRANT USAGE ON SCHEMA public TO escapade_report_fixture_client;
GRANT SELECT, INSERT, UPDATE, DELETE ON "PlanningGroupReport" TO escapade_report_fixture_client;

INSERT INTO "PlanningGroup" ("id", "ownerId", "name")
VALUES ('report-policy-group', 'test-a', 'Synthetic report policy group');
INSERT INTO "PlanningGroupReport" ("id", "groupId", "userId", "category")
VALUES ('report-policy-record', 'report-policy-group', 'test-b', 'PRIVACY');

SET LOCAL ROLE escapade_report_fixture_client;

DO $check$
BEGIN
    IF EXISTS (SELECT 1 FROM "PlanningGroupReport") THEN
        RAISE EXCEPTION 'Restricted role could read a private report';
    END IF;

    BEGIN
        INSERT INTO "PlanningGroupReport" ("id", "groupId", "userId", "category")
        VALUES ('unauthorized-report', 'report-policy-group', 'test-b', 'SPAM');
        RAISE EXCEPTION 'Restricted role could create a private report';
    EXCEPTION WHEN insufficient_privilege THEN
        NULL;
    END;

    UPDATE "PlanningGroupReport" SET "category" = 'SPAM' WHERE "id" = 'report-policy-record';
    IF FOUND THEN
        RAISE EXCEPTION 'Restricted role could update a private report';
    END IF;

    DELETE FROM "PlanningGroupReport" WHERE "id" = 'report-policy-record';
    IF FOUND THEN
        RAISE EXCEPTION 'Restricted role could delete a private report';
    END IF;
END;
$check$;

RESET ROLE;

DO $check$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM "PlanningGroupReport"
        WHERE "id" = 'report-policy-record' AND "category" = 'PRIVACY'
    ) THEN
        RAISE EXCEPTION 'Report changed during restricted role checks';
    END IF;

    DELETE FROM "PlanningGroup" WHERE "id" = 'report-policy-group';
    IF NOT EXISTS (SELECT 1 FROM "PlanningGroupReport" WHERE "id" = 'report-policy-record' AND "groupId" IS NULL) THEN
        RAISE EXCEPTION 'Group deletion did not detach the report';
    END IF;

    DELETE FROM "User" WHERE "id" = 'test-b';
    IF EXISTS (SELECT 1 FROM "PlanningGroupReport" WHERE "id" = 'report-policy-record') THEN
        RAISE EXCEPTION 'Reporter deletion did not remove the report';
    END IF;
END;
$check$;

ROLLBACK;

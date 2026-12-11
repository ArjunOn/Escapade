BEGIN;

CREATE ROLE escapade_message_fixture_client NOLOGIN NOSUPERUSER NOBYPASSRLS;
GRANT USAGE ON SCHEMA public TO escapade_message_fixture_client;
GRANT SELECT, INSERT, UPDATE, DELETE ON "PlanningGroupMessage" TO escapade_message_fixture_client;

INSERT INTO "PlanningGroup" ("id", "ownerId", "name")
VALUES ('message-policy-group', 'test-a', 'Synthetic messaging policy group');
INSERT INTO "PlanningGroupMessage" ("id", "groupId", "authorId", "operationId", "body")
VALUES
    ('owner-message', 'message-policy-group', 'test-a', '10000000-0000-4000-8000-000000000001', 'Synthetic owner text'),
    ('member-message', 'message-policy-group', 'test-b', '10000000-0000-4000-8000-000000000002', 'Synthetic member text');

SET LOCAL ROLE escapade_message_fixture_client;

DO $check$
BEGIN
    IF EXISTS (SELECT 1 FROM "PlanningGroupMessage") THEN
        RAISE EXCEPTION 'Restricted role could read private messages';
    END IF;

    BEGIN
        INSERT INTO "PlanningGroupMessage" ("id", "groupId", "authorId", "operationId", "body")
        VALUES ('unauthorized-message', 'message-policy-group', 'test-b', '10000000-0000-4000-8000-000000000003', 'Synthetic unauthorized text');
        RAISE EXCEPTION 'Restricted role could create a private message';
    EXCEPTION WHEN insufficient_privilege THEN
        NULL;
    END;

    UPDATE "PlanningGroupMessage" SET "body" = 'Modified text' WHERE "id" = 'member-message';
    IF FOUND THEN
        RAISE EXCEPTION 'Restricted role could update a private message';
    END IF;

    DELETE FROM "PlanningGroupMessage" WHERE "id" = 'member-message';
    IF FOUND THEN
        RAISE EXCEPTION 'Restricted role could delete a private message';
    END IF;
END;
$check$;

RESET ROLE;

DO $check$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM "PlanningGroupMessage" WHERE "id" = 'member-message' AND "body" = 'Synthetic member text'
    ) THEN
        RAISE EXCEPTION 'Message changed during restricted role checks';
    END IF;

    DELETE FROM "User" WHERE "id" = 'test-b';
    IF EXISTS (SELECT 1 FROM "PlanningGroupMessage" WHERE "id" = 'member-message')
        OR NOT EXISTS (SELECT 1 FROM "PlanningGroupMessage" WHERE "id" = 'owner-message') THEN
        RAISE EXCEPTION 'Author deletion did not isolate the message cascade';
    END IF;

    DELETE FROM "PlanningGroup" WHERE "id" = 'message-policy-group';
    IF EXISTS (SELECT 1 FROM "PlanningGroupMessage" WHERE "id" = 'owner-message') THEN
        RAISE EXCEPTION 'Group deletion did not cascade to the remaining messages';
    END IF;
END;
$check$;

ROLLBACK;

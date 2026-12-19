param(
    [Parameter(Mandatory)] [string] $PostgresBin,
    [Parameter(Mandatory)] [string] $ScratchRoot,
    [ValidateRange(1024, 65535)] [int] $Port = 47642,
    [switch] $WithHttp,
    [switch] $WithBrowser
)

$ErrorActionPreference = 'Stop'

if ($WithBrowser -and (-not $env:ESCAPADE_BROWSER_PATH -or
    -not (Test-Path -LiteralPath $env:ESCAPADE_BROWSER_PATH -PathType Leaf))) {
    throw '-WithBrowser requires ESCAPADE_BROWSER_PATH to identify an installed Chromium executable.'
}
$repo = Split-Path -Parent $PSScriptRoot
$bin = (Resolve-Path -LiteralPath $PostgresBin).Path
$scratch = (Resolve-Path -LiteralPath $ScratchRoot).Path
$runRoot = Join-Path $scratch ("escapade-db-" + [guid]::NewGuid().ToString('N'))
$cluster = Join-Path $runRoot 'cluster'
$dump = Join-Path $runRoot 'synthetic.dump'
$databaseUrl = "postgresql://escapade_test@127.0.0.1:${Port}/escapade_m0"
$restoreUrl = "postgresql://escapade_test@127.0.0.1:${Port}/escapade_restore"

function Invoke-Checked([string] $Command, [string[]] $Arguments) {
    & $Command @Arguments
    if ($LASTEXITCODE -ne 0) {
        throw "$([IO.Path]::GetFileName($Command)) failed with exit code $LASTEXITCODE"
    }
}

$previousDatabaseUrl = $env:DATABASE_URL
$previousDirectUrl = $env:DIRECT_URL
$started = $false
New-Item -ItemType Directory -Path $runRoot | Out-Null
Push-Location -LiteralPath $repo
try {
    $pg = Join-Path $bin 'pg_ctl'
    $prisma = Join-Path $repo 'node_modules/prisma/build/index.js'
    $env:DATABASE_URL = $databaseUrl
    $env:DIRECT_URL = $databaseUrl

    Invoke-Checked (Join-Path $bin 'initdb') @('-D', $cluster, '-U', 'escapade_test', '-A', 'trust', '--encoding=UTF8', '--no-locale')
    Invoke-Checked $pg @('-D', $cluster, '-l', (Join-Path $runRoot 'server.log'), '-w', '-t', '20', '-o', "-h 127.0.0.1 -p $Port -c unix_socket_directories=", 'start')
    $started = $true
    $createdb = Join-Path $bin 'createdb'
    $psql = Join-Path $bin 'psql'
    $connection = @('-h', '127.0.0.1', '-p', "$Port", '-U', 'escapade_test')
    Invoke-Checked $createdb ($connection + 'escapade_m0')
    Invoke-Checked $createdb ($connection + 'escapade_restore')

    Invoke-Checked node @($prisma, 'migrate', 'deploy')
    Invoke-Checked node @($prisma, 'migrate', 'deploy')
    Invoke-Checked node @($prisma, 'migrate', 'diff', '--from-url', $databaseUrl, '--to-schema-datamodel', 'prisma/schema.prisma', '--exit-code')
    Invoke-Checked $psql @('-X', '--dbname', $databaseUrl, '--set', 'ON_ERROR_STOP=1',
      '--file', 'tests/database-planner-catalog-migration.integration.sql')
    Invoke-Checked $psql @('-X', '--dbname', $databaseUrl, '--set', 'ON_ERROR_STOP=1',
      '--file', 'tests/database-external-event-price-migration.integration.sql')

    $fixture = @'
INSERT INTO "User" ("id", "authUserId", "email", "name", "updatedAt")
VALUES ('test-a', '00000000-0000-4000-8000-000000000001', 'person-a@example.test', 'Synthetic A', CURRENT_TIMESTAMP),
       ('test-b', NULL, 'person-b@example.test', 'Synthetic B', CURRENT_TIMESTAMP),
       ('test-c', NULL, 'person-c@example.test', 'Synthetic C', CURRENT_TIMESTAMP);
DO $check$
BEGIN
    BEGIN
        UPDATE "User" SET "authUserId" = '00000000-0000-4000-8000-000000000001' WHERE "id" = 'test-b';
        RAISE EXCEPTION 'Duplicate auth subject was accepted';
    EXCEPTION WHEN unique_violation THEN
        NULL;
    END;
END;
$check$;
INSERT INTO "Goal" ("id", "userId", "title", "type", "targetValue", "unit", "updatedAt")
VALUES ('goal-a', 'test-a', 'Synthetic goal', 'short_term', 1, 'events', CURRENT_TIMESTAMP);
'@
    # Windows PowerShell 5.1 strips quotes from native arguments, so pass SQL as files.
    $fixtureFile = Join-Path $runRoot 'fixture.sql'
    Set-Content -LiteralPath $fixtureFile -Value $fixture -Encoding ascii
    Invoke-Checked $psql @('-X', '--dbname', $databaseUrl, '--set', 'ON_ERROR_STOP=1', '--file', $fixtureFile)
    Invoke-Checked $psql @('-X', '--dbname', $databaseUrl, '--set', 'ON_ERROR_STOP=1',
      '--file', 'tests/database-row-level-security.integration.sql')
    Invoke-Checked $psql @('-X', '--dbname', $databaseUrl, '--set', 'ON_ERROR_STOP=1', '--file', 'tests/database-budget.integration.sql')
    Invoke-Checked $psql @('-X', '--dbname', $databaseUrl, '--set', 'ON_ERROR_STOP=1',
      '--file', 'tests/database-group-report-policy.integration.sql')
    Invoke-Checked $psql @('-X', '--dbname', $databaseUrl, '--set', 'ON_ERROR_STOP=1',
      '--file', 'tests/database-group-message-policy.integration.sql')
    Invoke-Checked (Join-Path $bin 'pg_dump') @('--format=custom', '--file', $dump, '--dbname', $databaseUrl)
    Invoke-Checked (Join-Path $bin 'pg_restore') @('--exit-on-error', '--dbname', $restoreUrl, $dump)
    $query = @"
SELECT "Goal"."title" FROM "Goal" JOIN "User" ON "Goal"."userId" = "User"."id"
WHERE "Goal"."id" = 'goal-a'
  AND "User"."id" = 'test-a'
  AND "User"."authUserId" = '00000000-0000-4000-8000-000000000001'
  AND (SELECT count(*) FROM "User" WHERE "authUserId" IS NULL) = 2
  AND EXISTS (
      SELECT 1 FROM "BudgetExpense"
      WHERE "id" = 'expense-a' AND "amountMinor" = 9007199254740997
  );
"@
    $queryFile = Join-Path $runRoot 'restore-query.sql'
    Set-Content -LiteralPath $queryFile -Value $query -Encoding ascii
    $restored = Invoke-Checked $psql @('-X', '--dbname', $restoreUrl, '--tuples-only', '--no-align', '--file', $queryFile)
    Invoke-Checked $psql @('-X', '--dbname', $restoreUrl, '--set', 'ON_ERROR_STOP=1',
      '--file', 'tests/database-row-level-security.integration.sql')
    if ($restored -cne 'Synthetic goal') { throw 'Restored fixture did not match' }
    Invoke-Checked $psql @('-X', '--dbname', $restoreUrl, '--set', 'ON_ERROR_STOP=1',
      '--file', 'tests/database-group-report-policy.integration.sql')
    Invoke-Checked $psql @('-X', '--dbname', $restoreUrl, '--set', 'ON_ERROR_STOP=1',
      '--file', 'tests/database-group-message-policy.integration.sql')
    Invoke-Checked node @($prisma, 'migrate', 'diff', '--from-url', $restoreUrl, '--to-schema-datamodel', 'prisma/schema.prisma', '--exit-code')
    Invoke-Checked node @('--experimental-strip-types', 'tests/database-identity.integration.mjs')
    Invoke-Checked node @('--experimental-strip-types', 'tests/database-settlement.integration.mjs')
    Invoke-Checked node @('--experimental-strip-types', 'tests/database-planner.integration.mjs')
    if ($WithHttp -or $WithBrowser) { Invoke-Checked node @('tests/authenticated-http.integration.mjs') }
    Write-Output "Verified migration, replay, schema parity and synthetic record restore. Artifacts: $runRoot"
}
finally {
    try {
        if ($started) {
            Invoke-Checked (Join-Path $bin 'pg_ctl') @('-D', $cluster, '-w', '-m', 'fast', 'stop')
        }
    }
    finally {
        $env:DATABASE_URL = $previousDatabaseUrl
        $env:DIRECT_URL = $previousDirectUrl
        Pop-Location
    }
}

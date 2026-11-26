param(
    [Parameter(Mandatory)] [string] $PostgresBin,
    [Parameter(Mandatory)] [string] $ScratchRoot,
    [ValidateRange(1024, 65535)] [int] $Port = 47642
)

$ErrorActionPreference = 'Stop'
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
    Invoke-Checked $pg @('-D', $cluster, '-l', (Join-Path $runRoot 'server.log'), '-w', '-t', '20', '-o', "-h 127.0.0.1 -p $Port", 'start')
    $started = $true
    $createdb = Join-Path $bin 'createdb'
    $psql = Join-Path $bin 'psql'
    $connection = @('-h', '127.0.0.1', '-p', "$Port", '-U', 'escapade_test')
    Invoke-Checked $createdb ($connection + 'escapade_m0')
    Invoke-Checked $createdb ($connection + 'escapade_restore')

    Invoke-Checked node @($prisma, 'migrate', 'deploy')
    Invoke-Checked node @($prisma, 'migrate', 'deploy')
    Invoke-Checked node @($prisma, 'migrate', 'diff', '--from-url', $databaseUrl, '--to-schema-datamodel', 'prisma/schema.prisma', '--exit-code')

    $fixture = @"
INSERT INTO "User" ("id", "email", "name", "updatedAt")
VALUES ('test-a', 'person-a@example.test', 'Synthetic A', CURRENT_TIMESTAMP);
INSERT INTO "Goal" ("id", "userId", "title", "type", "targetValue", "unit", "updatedAt")
VALUES ('goal-a', 'test-a', 'Synthetic goal', 'short_term', 1, 'events', CURRENT_TIMESTAMP);
"@
    Invoke-Checked $psql @('-X', '--dbname', $databaseUrl, '--set', 'ON_ERROR_STOP=1', '--command', $fixture)
    Invoke-Checked (Join-Path $bin 'pg_dump') @('--format=custom', '--file', $dump, '--dbname', $databaseUrl)
    Invoke-Checked (Join-Path $bin 'pg_restore') @('--exit-on-error', '--dbname', $restoreUrl, $dump)
    $query = @"
SELECT "Goal"."title" FROM "Goal" JOIN "User" ON "Goal"."userId" = "User"."id"
WHERE "Goal"."id" = 'goal-a' AND "User"."email" = 'person-a@example.test';
"@
    $restored = Invoke-Checked $psql @('-X', '--dbname', $restoreUrl, '--tuples-only', '--no-align', '--command', $query)
    if ($restored -cne 'Synthetic goal') { throw 'Restored fixture did not match' }
    Invoke-Checked node @($prisma, 'migrate', 'diff', '--from-url', $restoreUrl, '--to-schema-datamodel', 'prisma/schema.prisma', '--exit-code')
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

[CmdletBinding()]
param([Parameter(Mandatory=$true)][string]$RepoPath)
$ErrorActionPreference = 'Stop'
if (-not (Test-Path -LiteralPath $RepoPath -PathType Container)) { throw 'Repository directory not found.' }
$root = (Resolve-Path -LiteralPath $RepoPath).Path
Write-Output 'READ-ONLY PREFLIGHT: no installs, builds, migrations or network calls.'
Push-Location -LiteralPath $root
try {
    foreach ($tool in @('git','node','npm.cmd','docker','ollama','python','codex','code')) {
        $found = Get-Command $tool -ErrorAction SilentlyContinue
        Write-Output ("{0}: {1}" -f $tool, $(if ($found) {'available'} else {'not found on PATH'}))
    }
    if (Get-Command git -ErrorAction SilentlyContinue) {
        & git --version
        & git --no-optional-locks rev-parse --show-toplevel
        if ($LASTEXITCODE -eq 0) {
            & git --no-optional-locks -c core.fsmonitor=false status --short --branch
            & git --no-optional-locks branch -vv --no-abbrev
            & git --no-optional-locks log -1 --format='%H %cs'
            & git --no-optional-locks branch -a
        } else { Write-Warning 'Not a Git worktree.' }
    }
    if (Get-Command node -ErrorAction SilentlyContinue) { & node --version }
    if (Get-Command codex -ErrorAction SilentlyContinue) { & codex --version }
    if (Get-Command npm.cmd -ErrorAction SilentlyContinue) { & npm.cmd --version }
    foreach ($file in @('package.json','package-lock.json','prisma/schema.prisma','prisma/migrations','AGENTS.md','.codex/config.toml','.codex/agents','.agents/skills','.github/workflows','.env.example')) {
        Write-Output ("{0}: {1}" -f $file, (Test-Path -LiteralPath $file))
    }
    if (Test-Path -LiteralPath 'package.json') {
        $manifest = Get-Content -LiteralPath 'package.json' -Raw | ConvertFrom-Json
        Write-Output ('Declared engines: ' + ($manifest.engines | ConvertTo-Json -Compress))
        Write-Output 'Script names (not executed):'
        if ($manifest.scripts) { $manifest.scripts.PSObject.Properties.Name }
        Write-Output 'Declared dependency names (versions require manual review):'
        foreach ($section in @('dependencies','devDependencies')) {
            if ($manifest.$section) { $manifest.$section.PSObject.Properties.Name }
        }
    }
    Write-Output 'Preflight complete. Runtime, database and tests NOT verified.'
} finally { Pop-Location }

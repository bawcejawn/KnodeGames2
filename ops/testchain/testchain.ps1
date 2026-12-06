<#
  Knode private TEST chain (D-1102): a brand-new Koinos chain on this PC, in its own folder and Docker project.
  It starts from its own genesis (block 0) with its own throwaway key and produces a block every 5 seconds from block 1:
  no peers, no sync, no chain download. Your live nodes are not touched (see "Safety" below).

  Run in PowerShell from your KnodeGames2 folder (e.g. C:\knodegames2), after `npm ci`:
      powershell -ExecutionPolicy Bypass -File ops\testchain\testchain.ps1 start    set up (first time) and start
      powershell -ExecutionPolicy Bypass -File ops\testchain\testchain.ps1 status   block height, chain id, test wallets
      powershell -ExecutionPolicy Bypass -File ops\testchain\testchain.ps1 stop     stop it (its data is kept)
      powershell -ExecutionPolicy Bypass -File ops\testchain\testchain.ps1 reset    stop it and DELETE the test chain (asks: type RESET)

  Safety:
    - its own folder C:\kg-testchain, Docker project "kg-testchain", ports 8180 (RPC), 5772 / 15772 (internal queue),
      all on 127.0.0.1 only; no P2P service at all.
    - it refuses the live nodes' folders and projects, and any port that is already in use.
    - every key is new and throwaway, made here, kept in C:\kg-testchain\keys (never printed). It never reads a .env.
    - it shares only Docker's read-only images with the live nodes (the same Koinos versions), not their containers or data.
#>
param(
  [Parameter(Mandatory = $true, Position = 0)][ValidateSet("start", "stop", "status", "reset")][string]$Action,
  [string]$Root = "C:\kg-testchain"
)
$ErrorActionPreference = "Stop"
function Step($text) { Write-Host "`n== $text ==" -ForegroundColor Cyan }
function Ok($text) { Write-Host "   OK  $text" -ForegroundColor Green }
function WriteNoBom($path, $text) { [IO.File]::WriteAllText($path, $text, (New-Object Text.UTF8Encoding $false)) }

$Project = "kg-testchain"
$Ports = @{ JSONRPC_PORT = 8180; AMQP_PORT = 5772; AMQP_ADMIN_PORT = 15772 }
# The same official node setup as the live nodes (ops\node\setup-node.ps1; a test keeps the two equal).
$KoinosCommit = "b05b8337d0a8d09748f9c2d1faef810ee2f5de28"
# The KOIN contract with Mana (from @roamin/local-koinos 0.4.16, MIT); tools\testchain.ts checks its SHA-256.
$KoinPackage = "@roamin/local-koinos@0.4.16"
$LiveRoots = @("C:\kpred-node", "C:\kpred-desk-node", "C:\koinos-personal", "C:\kpred-testnet")
$LiveProjects = @("kpred-node", "kpred-desk-node", "koinos-personal", "kpred-testnet")
$Services = @("amqp", "chain", "mempool", "block_store", "block_producer", "jsonrpc")   # no p2p: it talks to nobody

# ------------- guards (every action) -------------
$full = [IO.Path]::GetFullPath($Root).TrimEnd('\')
foreach ($live in $LiveRoots) {
  if ($full -ieq $live -or $full.StartsWith("$live\", [StringComparison]::OrdinalIgnoreCase) -or $live.StartsWith("$full\", [StringComparison]::OrdinalIgnoreCase)) {
    throw "$Root is (or holds) a LIVE node folder ($live). Nothing was done."
  }
}
if ($LiveProjects -contains $Project) { throw "Project name $Project is a live node's. Nothing was done." }
$repoDir = (Resolve-Path (Join-Path $PSScriptRoot "..\..")).Path
$koinos = Join-Path $Root "koinos"
$envFile = Join-Path $koinos ".env"
if ((Test-Path $envFile) -and -not (Select-String -Path $envFile -Pattern "^COMPOSE_PROJECT_NAME=$Project$" -Quiet)) {
  throw "$envFile is not the test chain's (another Docker project). Nothing was done."
}
try { $null = docker version --format '{{.Server.Version}}' 2>$null; if ($LASTEXITCODE -ne 0) { throw "x" } }
catch { throw "Docker isn't running. Start Docker Desktop, then run this again." }

# Explicit arguments only (no $args splatting, no npx/.ps1 shims): node.exe (running the repo's own tsx) and docker.exe get exactly these words.
function Compose([string[]]$Words) { Push-Location $koinos; try { & docker compose -p $Project @Words; if ($LASTEXITCODE -ne 0) { throw "docker compose $($Words -join ' ') failed" } } finally { Pop-Location } }
function Tool([string]$Cmd) {
  Push-Location $repoDir
  try { & node (Join-Path $repoDir "node_modules\tsx\dist\cli.mjs") tools/testchain.ts $Cmd --root $Root; if ($LASTEXITCODE -ne 0) { throw "tools/testchain.ts $Cmd failed (see above)" } } finally { Pop-Location }
}
function Running { if (-not (Test-Path $envFile)) { return @() }; Push-Location $koinos; try { @(docker compose -p $Project ps --services --status running 2>$null) } finally { Pop-Location } }

if ($Action -eq "status") {
  if (-not (Test-Path $envFile)) { Write-Host "No test chain in $Root. Start one with: ...testchain.ps1 start"; return }
  Compose @("ps")
  Tool status
  return
}

if ($Action -eq "stop") {
  if (-not (Test-Path $envFile)) { Write-Host "No test chain in $Root."; return }
  Compose @("stop")
  Ok "test chain stopped (data kept in $Root; start again with: ...testchain.ps1 start)"
  return
}

if ($Action -eq "reset") {
  if (-not (Test-Path $Root)) { Write-Host "No test chain in $Root."; return }
  $answer = Read-Host "This deletes the TEST chain in $Root (its blocks, test keys and test wallets). Type RESET"
  if ($answer -cne "RESET") { throw "Not confirmed. Nothing was deleted." }
  if (Test-Path $envFile) { Compose @("down") }
  foreach ($d in @("basedir", "keys")) { $p = Join-Path $Root $d; if (Test-Path $p) { Remove-Item -LiteralPath $p -Recurse -Force } }
  foreach ($f in @("testchain.json", "koinos\config\genesis_data.json", "koinos\config\config.yml")) { $p = Join-Path $Root $f; if (Test-Path $p) { Remove-Item -LiteralPath $p -Force } }
  Ok "test chain deleted. Start a new one with: ...testchain.ps1 start"
  return
}

# ------------- start -------------
Step "1/4 Folder and official node setup"
New-Item -ItemType Directory -Force $Root | Out-Null
if (-not (Test-Path $koinos)) {
  git clone https://github.com/koinos/koinos.git $koinos; if ($LASTEXITCODE -ne 0) { throw "git clone failed" }
  git -C $koinos -c advice.detachedHead=false checkout $KoinosCommit; if ($LASTEXITCODE -ne 0) { throw "Couldn't check out commit $KoinosCommit." }
}
if ((git -C $koinos rev-parse HEAD).Trim() -ne $KoinosCommit) { throw "$koinos is not the pinned commit $KoinosCommit." }
New-Item -ItemType Directory -Force (Join-Path $koinos "config") | Out-Null
foreach ($f in @("koinos_descriptors.pb", "rabbitmq.conf")) { Copy-Item (Join-Path $koinos "config-example\$f") (Join-Path $koinos "config\$f") -Force }
$tags = Get-Content (Join-Path $koinos "env.example") | Where-Object { $_ -match "^[A-Z_]+_TAG=" }
$envText = @("# Knode TEST chain (D-1102). Not a live node.", "COMPOSE_PROJECT_NAME=$Project", "BASEDIR=$(((Join-Path $Root 'basedir') -replace '\\', '/'))",
  "COMPOSE_PROFILES=block_producer,jsonrpc", "JSONRPC_INTERFACE=127.0.0.1", "AMQP_INTERFACE=127.0.0.1", "AMQP_ADMIN_INTERFACE=127.0.0.1", "P2P_INTERFACE=127.0.0.1", "P2P_PORT=8988") +
  ($Ports.GetEnumerator() | Sort-Object Name | ForEach-Object { "$($_.Name)=$($_.Value)" }) + $tags
WriteNoBom $envFile (($envText -join "`n") + "`n")
Ok "$Root (Docker project $Project, RPC http://127.0.0.1:$($Ports.JSONRPC_PORT))"

Step "2/4 Ports"
if ((Running).Count -eq 0) {
  foreach ($p in $Ports.Values) {
    if (Get-NetTCPConnection -LocalPort $p -State Listen -ErrorAction SilentlyContinue) { throw "Port $p is already in use (by something else). Nothing was started." }
  }
}
Ok "ports $($Ports.Values -join ', ') are the test chain's"

Step "3/4 Throwaway keys and genesis (first time only)"
if (-not (Test-Path (Join-Path $Root "keys\keys.json"))) {
  $dl = Join-Path $Root "downloads"
  New-Item -ItemType Directory -Force $dl | Out-Null
  Push-Location $dl
  try {
    npm pack $KoinPackage --silent | Out-Null; if ($LASTEXITCODE -ne 0) { throw "npm pack $KoinPackage failed" }
    tar -xzf (Get-ChildItem "roamin-local-koinos-*.tgz" | Select-Object -First 1).FullName package/system-contracts/koin.wasm package/system-contracts/name_service.wasm
    if ($LASTEXITCODE -ne 0) { throw "couldn't unpack koin.wasm and name_service.wasm" }
  } finally { Pop-Location }
  Tool init
} else { Ok "already made (keys in $Root\keys)" }

Step "4/4 Starting the test chain"
Compose (@("up", "-d") + $Services)
Tool bootstrap
Write-Host ""
Write-Host "Done. Give Seed Sponsor the RPC and chain id above. Stop: ...testchain.ps1 stop   Delete: ...testchain.ps1 reset" -ForegroundColor Cyan

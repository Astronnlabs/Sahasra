<#
.SYNOPSIS
  Auto-deploys SAHAASRA from Windows to the Ubuntu 22.04 VPS (default: 66.116.247.152).

.DESCRIPTION
  1. Optionally commits and pushes local git changes to origin/main (since the server deploys from GitHub).
  2. Connects to the VPS as root via OpenSSH. If SSH key auth is not yet configured, it sets up
     ~/.ssh/id_ed25519 on the server on first run using your VPS password (from -Password,
     $env:SAHASRA_VPS_PASSWORD, or a secure prompt) so future deploys are passwordless.
  3. Runs first-time server setup (deploy/vps/setup.sh) if /srv/sahaasra/app is not present yet.
  4. Runs bash /srv/sahaasra/app/deploy/vps/deploy.sh and verifies health.

.EXAMPLE
  powershell -ExecutionPolicy Bypass -File .\deploy\vps\auto-deploy.ps1

.EXAMPLE
  $env:SAHASRA_VPS_PASSWORD = 'your-password'
  powershell -ExecutionPolicy Bypass -File .\deploy\vps\auto-deploy.ps1 -AutoCommit
#>
[CmdletBinding()]
param(
  [string]$HostIp = '66.116.247.152',
  [string]$User = 'root',
  [int]$Port = 22,
  [string]$Branch = 'main',
  [string]$Password = $env:SAHASRA_VPS_PASSWORD,
  [string]$CommitMessage = '',
  [switch]$AutoCommit,
  [switch]$SkipPush,
  [switch]$RunSetup
)

$ErrorActionPreference = 'Stop'
$RepoRoot = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
Set-Location $RepoRoot

function Write-Step([string]$msg) {
  Write-Host "`n==> $msg" -ForegroundColor Cyan
}

function ConvertFrom-SecureToPlain([Security.SecureString]$sec) {
  $bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($sec)
  try {
    return [Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr)
  } finally {
    [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr)
  }
}

# 1. Check git status and push to origin/$Branch so the VPS pulls the latest code.
if (-not $SkipPush) {
  Write-Step "Checking git status"
  $dirty = git status --porcelain
  if ($dirty) {
    Write-Host $dirty
    $doCommit = $AutoCommit
    if (-not $doCommit) {
      $ans = Read-Host "Commit and push local changes to origin/$Branch before deploying? [Y/n]"
      $doCommit = ($ans -eq '' -or $ans -match '^[Yy]')
    }
    if ($doCommit) {
      if (-not $CommitMessage) {
        $CommitMessage = "Deploy $(Get-Date -Format 'yyyy-MM-dd HH:mm')"
      }
      git add -A
      git commit -m $CommitMessage
      if ($LASTEXITCODE -ne 0) { throw "git commit failed." }
    } else {
      Write-Warning "Skipping commit — the server will deploy whatever is currently on origin/$Branch."
    }
  }

  $ahead = (git rev-list "origin/$Branch..HEAD" --count 2>$null)
  if ($LASTEXITCODE -eq 0 -and [int]$ahead -gt 0) {
    Write-Step "Pushing $ahead commit(s) to origin/$Branch"
    git push origin $Branch
    if ($LASTEXITCODE -ne 0) { throw "git push failed." }
  } else {
    Write-Host "Local $Branch is up to date with origin/$Branch."
  }
}

# 2. Ensure OpenSSH is available and check/install SSH key auth.
if (-not (Get-Command ssh -ErrorAction SilentlyContinue)) {
  throw "OpenSSH client (ssh.exe) was not found. Enable 'OpenSSH Client' in Windows Optional Features."
}

$Target = "$User@$HostIp"
$SshDir = Join-Path $env:USERPROFILE '.ssh'
$KeyPath = Join-Path $SshDir 'id_ed25519'
$PubPath = "$KeyPath.pub"

function Invoke-SshKeyOnly([string]$RemoteCmd) {
  $prevErr = $ErrorActionPreference
  $ErrorActionPreference = 'Continue'
  try {
    & ssh -p $Port -o BatchMode=yes -o ConnectTimeout=10 -o StrictHostKeyChecking=accept-new $Target $RemoteCmd | Out-Host
    return [int]$LASTEXITCODE
  } finally {
    $ErrorActionPreference = $prevErr
  }
}

Write-Step "Connecting to $Target"
$prevErr = $ErrorActionPreference
$ErrorActionPreference = 'Continue'
& ssh -p $Port -o BatchMode=yes -o ConnectTimeout=10 -o StrictHostKeyChecking=accept-new $Target 'echo ok' 2>$null | Out-Null
$keyOk = ($LASTEXITCODE -eq 0)
$ErrorActionPreference = $prevErr

if (-not $keyOk) {
  if (-not (Test-Path $PubPath)) {
    Write-Step "Creating local SSH key ($KeyPath)"
    New-Item -ItemType Directory -Force -Path $SshDir | Out-Null
    $proc = Start-Process -FilePath 'ssh-keygen.exe' -ArgumentList @('-t', 'ed25519', '-N', '""', '-f', "`"$KeyPath`"") -NoNewWindow -Wait -PassThru
    if ($proc.ExitCode -ne 0 -or -not (Test-Path $PubPath)) { throw "ssh-keygen failed." }
  }

  if (-not $Password) {
    $sec = Read-Host "Enter SSH password for $Target" -AsSecureString
    $Password = ConvertFrom-SecureToPlain $sec
  }
  if (-not $Password) { throw "SSH password is required for initial key setup." }

  $PubKey = (Get-Content -Raw $PubPath).Trim()
  $PubKeyB64 = [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($PubKey))
  $AskPassCmd = Join-Path $env:TEMP "sahaasra-askpass-$PID.cmd"
  @(
    '@echo off'
    'powershell -NoProfile -Command "[Console]::Out.WriteLine($env:SAHASRA_ASKPASS_VAL)"'
  ) | Set-Content -Path $AskPassCmd -Encoding ASCII

  $prevAskPass = $env:SSH_ASKPASS
  $prevReq = $env:SSH_ASKPASS_REQUIRE
  $prevDisp = $env:DISPLAY
  $prevVal = $env:SAHASRA_ASKPASS_VAL

  try {
    $env:SSH_ASKPASS = $AskPassCmd
    $env:SSH_ASKPASS_REQUIRE = 'force'
    $env:DISPLAY = '1'
    $env:SAHASRA_ASKPASS_VAL = $Password

    Write-Step "Installing SSH public key on $Target (one-time setup)"
    $installKeyCmd = "umask 077 && mkdir -p ~/.ssh && KEY=`$(echo '$PubKeyB64' | base64 -d) && (grep -qxF `"`$KEY`" ~/.ssh/authorized_keys 2>/dev/null || echo `"`$KEY`" >> ~/.ssh/authorized_keys)"
    & ssh -p $Port -o PubkeyAuthentication=no -o ConnectTimeout=15 -o StrictHostKeyChecking=accept-new $Target $installKeyCmd
    if ($LASTEXITCODE -ne 0) { throw "Failed to authenticate with $Target. Check IP, port, or password." }
  } finally {
    Remove-Item -Path $AskPassCmd -Force -ErrorAction SilentlyContinue
    $env:SSH_ASKPASS = $prevAskPass
    $env:SSH_ASKPASS_REQUIRE = $prevReq
    $env:DISPLAY = $prevDisp
    $env:SAHASRA_ASKPASS_VAL = $prevVal
    $Password = $null
  }
}

# 3. Check whether first-time setup is needed on the server.
$hasApp = (Invoke-SshKeyOnly 'test -f /srv/sahaasra/app/deploy/vps/deploy.sh') -eq 0
if ($RunSetup -or -not $hasApp) {
  Write-Step "Running first-time server setup (deploy/vps/setup.sh)"
  $SetupLocal = Join-Path $PSScriptRoot 'setup.sh'
  & scp -P $Port -o BatchMode=yes -o StrictHostKeyChecking=accept-new $SetupLocal "${Target}:/tmp/sahaasra-setup.sh"
  if ($LASTEXITCODE -ne 0) { throw "Failed to upload setup.sh." }
  $rc = Invoke-SshKeyOnly 'sed -i "s/\r$//" /tmp/sahaasra-setup.sh && bash /tmp/sahaasra-setup.sh && rm -f /tmp/sahaasra-setup.sh'
  if ($rc -ne 0) { throw "Server setup failed (exit code $rc)." }
}

# 4. Run deploy.sh on the server.
Write-Step "Deploying SAHAASRA on $Target"
$rc = Invoke-SshKeyOnly 'bash /srv/sahaasra/app/deploy/vps/deploy.sh'
if ($rc -ne 0) { throw "Remote deploy failed (exit code $rc)." }

# 5. Check SSL status so the user knows if Certbot still needs to be run.
$hasCert = (Invoke-SshKeyOnly 'test -d /etc/letsencrypt/live/sahaasra.in') -eq 0
if (-not $hasCert) {
  Write-Host "`nNOTE: HTTPS certificate for sahaasra.in / app.sahaasra.in is not installed yet." -ForegroundColor Yellow
  Write-Host "Once DNS A records point to $HostIp, run on the server:" -ForegroundColor Yellow
  Write-Host "  ssh $Target `"certbot --nginx -d sahaasra.in -d www.sahaasra.in -d app.sahaasra.in -m astronnlabs@gmail.com --agree-tos -n --redirect`"" -ForegroundColor White
}

Write-Host "`nDeploy complete! Live at https://app.sahaasra.in (and http://$HostIp)" -ForegroundColor Green

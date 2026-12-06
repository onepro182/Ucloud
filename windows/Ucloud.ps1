# Ucloud launcher (Windows): Start / Stop the server + tunnel, publish the address for the phone app.
# Free tools only: Node.js portable (nodejs.org) and cloudflared (Cloudflare). First start downloads them (~100 Mo) into .\bin
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms; Add-Type -AssemblyName System.Drawing
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$bin = Join-Path $root 'bin'; $data = Join-Path $env:USERPROFILE 'Ucloud-data'
$serverDir = Join-Path $root 'server'; if (-not (Test-Path $serverDir)) { $serverDir = Join-Path (Split-Path $root) 'server' }
$cfg = Join-Path $data 'config.txt'; $log = Join-Path $data 'tunnel.log'
New-Item -ItemType Directory -Force $bin, $data | Out-Null
if (-not (Test-Path $cfg)) { [guid]::NewGuid().ToString('N') + [guid]::NewGuid().ToString('N') | Set-Content $cfg }  # private publish key, stays on this PC
$key = (Get-Content $cfg -Raw).Trim()
$script:node = $null; $script:cf = $null; $script:url = ''

$f = New-Object Windows.Forms.Form; $f.Text = 'Ucloud'; $f.Size = '420,300'; $f.StartPosition = 'CenterScreen'; $f.BackColor = '#0b1020'; $f.ForeColor = 'White'; $f.FormBorderStyle = 'FixedSingle'; $f.MaximizeBox = $false
$t = New-Object Windows.Forms.Label; $t.Text = 'Ucloud'; $t.Font = 'Segoe UI,20,style=Bold'; $t.Location = '20,10'; $t.AutoSize = $true
$st = New-Object Windows.Forms.Label; $st.Text = 'Arrêté'; $st.Font = 'Segoe UI,13'; $st.Location = '20,60'; $st.Size = '370,28'; $st.ForeColor = 'Orange'
$ad = New-Object Windows.Forms.TextBox; $ad.ReadOnly = $true; $ad.Location = '20,95'; $ad.Size = '370,24'
$msg = New-Object Windows.Forms.Label; $msg.Location = '20,130'; $msg.Size = '370,60'; $msg.Font = 'Segoe UI,9'
$b1 = New-Object Windows.Forms.Button; $b1.Text = 'DÉMARRER'; $b1.Location = '20,200'; $b1.Size = '170,45'; $b1.BackColor = '#1f9d55'; $b1.FlatStyle = 'Flat'
$b2 = New-Object Windows.Forms.Button; $b2.Text = 'ARRÊTER'; $b2.Location = '220,200'; $b2.Size = '170,45'; $b2.BackColor = '#b3261e'; $b2.FlatStyle = 'Flat'; $b2.Enabled = $false
$f.Controls.AddRange(@($t, $st, $ad, $msg, $b1, $b2))
function Say($s) { $msg.Text = $s; [Windows.Forms.Application]::DoEvents() }

function Get-File($url, $dest) { Say "Téléchargement: $url"; Invoke-WebRequest -Uri $url -OutFile $dest -UseBasicParsing }
function Ensure-Tools {
  $nodeExe = Join-Path $bin 'node\node.exe'
  if (-not (Test-Path $nodeExe)) {
    $sums = (Invoke-WebRequest 'https://nodejs.org/dist/latest-v22.x/SHASUMS256.txt' -UseBasicParsing).Content
    $name = ($sums -split "`n" | Where-Object { $_ -match 'node-v[\d.]+-win-x64\.zip' } | Select-Object -First 1) -replace '^\S+\s+', ''
    $name = $name.Trim(); $zip = Join-Path $bin 'node.zip'
    Get-File "https://nodejs.org/dist/latest-v22.x/$name" $zip
    Say 'Décompression de Node.js...'; Expand-Archive $zip -DestinationPath $bin -Force; Remove-Item $zip
    $ex = Join-Path $bin ($name -replace '\.zip$', ''); if (Test-Path $ex) { Move-Item $ex (Join-Path $bin 'node') -Force }
  }
  $cfExe = Join-Path $bin 'cloudflared.exe'
  if (-not (Test-Path $cfExe)) { Get-File 'https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-windows-amd64.exe' $cfExe }
  return @($nodeExe, $cfExe)
}
function Publish($u) {
  $body = @{ key = $key; url = $u } | ConvertTo-Json
  try { Invoke-RestMethod -Method Post -Uri 'https://ucloud-dl.pages.dev/set' -Body $body -ContentType 'application/json' | Out-Null; return $true } catch { Say "Publication de l'adresse impossible: $($_.Exception.Message)"; return $false }
}
$b1.Add_Click({
  try {
    $b1.Enabled = $false; $st.Text = 'Démarrage...'; $st.ForeColor = 'Orange'
    $nodeExe, $cfExe = Ensure-Tools
    Say 'Démarrage du serveur...'
    $env:PORT = '8090'; $env:UCLOUD_DATA = $data
    $script:node = Start-Process $nodeExe -ArgumentList 'server.js' -WorkingDirectory $serverDir -WindowStyle Hidden -PassThru
    Start-Sleep 2
    Say 'Ouverture du tunnel (accès depuis le téléphone)...'
    if (Test-Path $log) { Remove-Item $log -Force }
    $script:cf = Start-Process $cfExe -ArgumentList 'tunnel','--url','http://localhost:8090','--no-autoupdate','--logfile',$log -WindowStyle Hidden -PassThru
    $u = ''
    for ($i = 0; $i -lt 40 -and -not $u; $i++) { Start-Sleep 1; [Windows.Forms.Application]::DoEvents()
      if (Test-Path $log) { $m = [regex]::Match((Get-Content $log -Raw -ErrorAction SilentlyContinue), 'https://[a-z0-9-]+\.trycloudflare\.com'); if ($m.Success) { $u = $m.Value } } }
    if (-not $u) { throw "Tunnel indisponible (Cloudflare occupé). Réessaie dans 1 minute. Le serveur marche en local: http://localhost:8090" }
    $script:url = $u; $ad.Text = $u
    if (Publish $u) { Say "Le téléphone trouve l'adresse tout seul. Garde cette fenêtre ouverte." }
    $st.Text = 'EN MARCHE'; $st.ForeColor = 'LightGreen'; $b2.Enabled = $true
  } catch { $st.Text = 'Erreur'; $st.ForeColor = 'Red'; Say $_.Exception.Message; $b1.Enabled = $true }
})
function Stop-All {
  foreach ($p in @($script:cf, $script:node)) { if ($p -and -not $p.HasExited) { try { $p.Kill() } catch {} } }
  $script:cf = $null; $script:node = $null
}
$b2.Add_Click({ Stop-All; $st.Text = 'Arrêté'; $st.ForeColor = 'Orange'; $ad.Text = ''; Say ("Serveur arrêté. Tes fichiers restent dans $data"); $b2.Enabled = $false; $b1.Enabled = $true })
$f.Add_FormClosing({ Stop-All })
[Windows.Forms.Application]::Run($f)

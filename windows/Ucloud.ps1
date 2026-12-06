# Ucloud launcher (Windows): Start / Stop the server + tunnel, publish the address for the phone app.
# Free tools only: Node.js portable (nodejs.org) and cloudflared (Cloudflare). First start downloads them (~100 Mo) into .\bin
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$bin = Join-Path $root 'bin'
$data = Join-Path $env:USERPROFILE 'Ucloud-data'
$serverDir = Join-Path $root 'server'
if (-not (Test-Path $serverDir)) { $serverDir = Join-Path (Split-Path $root) 'server' }
$cfg = Join-Path $data 'config.txt'
$log = Join-Path $data 'tunnel.log'
New-Item -ItemType Directory -Force $bin, $data | Out-Null
if (-not (Test-Path $cfg)) { [guid]::NewGuid().ToString('N') + [guid]::NewGuid().ToString('N') | Set-Content $cfg }  # private publish key, stays on this PC
$key = (Get-Content $cfg -Raw).Trim()

# Shared state between the UI thread and the background worker (keeps the window responsive)
$sync = [hashtable]::Synchronized(@{ Msg = ''; State = 'idle'; Url = ''; NodePid = 0; CfPid = 0; Cancel = $false })
$script:ps = $null
$script:lastMsg = ''

$f = New-Object Windows.Forms.Form; $f.Text = 'Ucloud'; $f.Size = '420,300'; $f.StartPosition = 'CenterScreen'; $f.BackColor = '#0b1020'; $f.ForeColor = 'White'; $f.FormBorderStyle = 'FixedSingle'; $f.MaximizeBox = $false
$t = New-Object Windows.Forms.Label; $t.Text = 'Ucloud'; $t.Font = 'Segoe UI,20,style=Bold'; $t.Location = '20,10'; $t.AutoSize = $true
$st = New-Object Windows.Forms.Label; $st.Text = 'Arrêté'; $st.Font = 'Segoe UI,13'; $st.Location = '20,60'; $st.Size = '370,28'; $st.ForeColor = 'Orange'
$ad = New-Object Windows.Forms.TextBox; $ad.ReadOnly = $true; $ad.Location = '20,95'; $ad.Size = '370,24'
$msg = New-Object Windows.Forms.Label; $msg.Location = '20,130'; $msg.Size = '370,60'; $msg.Font = 'Segoe UI,9'
$b1 = New-Object Windows.Forms.Button; $b1.Text = 'DÉMARRER'; $b1.Location = '20,200'; $b1.Size = '170,45'; $b1.BackColor = '#1f9d55'; $b1.FlatStyle = 'Flat'
$b2 = New-Object Windows.Forms.Button; $b2.Text = 'ARRÊTER'; $b2.Location = '220,200'; $b2.Size = '170,45'; $b2.BackColor = '#b3261e'; $b2.FlatStyle = 'Flat'; $b2.Enabled = $false
$f.Controls.AddRange(@($t, $st, $ad, $msg, $b1, $b2))

$worker = {
  param($sync, $bin, $data, $serverDir, $key, $log)
  $ErrorActionPreference = 'Stop'
  [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
  function Say($s) { $sync.Msg = $s }
  function Get-File($url, $dest) { Say "Téléchargement: $url"; (New-Object Net.WebClient).DownloadFile($url, $dest) }
  try {
    $nodeExe = $null
    $sysNode = Get-Command node -ErrorAction SilentlyContinue
    if ($sysNode) {
      try {
        $v = & $sysNode.Source --version 2>$null
        if ($v -match '^v(\d+)\.(\d+)') {
          if ([int]$Matches[1] -gt 22 -or ([int]$Matches[1] -eq 22 -and [int]$Matches[2] -ge 13)) { $nodeExe = $sysNode.Source }
        }
      } catch {}
    }
    if ($nodeExe) { Say "Node.js déjà installé ($v), aucun téléchargement." }
    if (-not $nodeExe) {
      $nodeExe = Join-Path $bin 'node\node.exe'
    if (-not (Test-Path $nodeExe)) {
      Say 'Vérification de Node.js...'
      $sums = (New-Object Net.WebClient).DownloadString('https://nodejs.org/dist/latest-v22.x/SHASUMS256.txt')
      $name = ($sums -split "`n" | Where-Object { $_ -match 'node-v[\d.]+-win-x64\.zip' } | Select-Object -First 1) -replace '^\S+\s+', ''
      $name = $name.Trim(); $zip = Join-Path $bin 'node.zip'
      Get-File "https://nodejs.org/dist/latest-v22.x/$name" $zip
      if ($sync.Cancel) { return }
      Say 'Décompression de Node.js (1 à 2 minutes)...'
      $nodeDir = Join-Path $bin 'node'
      if (Test-Path $nodeDir) { Remove-Item $nodeDir -Recurse -Force }
      Expand-Archive $zip -DestinationPath $bin -Force
      Remove-Item $zip -Force
      $ex = Join-Path $bin ($name -replace '\.zip$', '')
      if (Test-Path $ex) { Move-Item $ex $nodeDir -Force }
    }
    }
    $cfExe = $null
    $sysCf = Get-Command cloudflared -ErrorAction SilentlyContinue
    if ($sysCf) { $cfExe = $sysCf.Source; Say 'cloudflared déjà installé, aucun téléchargement.' }
    if (-not $cfExe) {
      $cfExe = Join-Path $bin 'cloudflared.exe'
      if (-not (Test-Path $cfExe)) { Get-File 'https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-windows-amd64.exe' $cfExe }
    }
    if ($sync.Cancel) { return }
    Say 'Démarrage du serveur...'
    $env:PORT = '8090'; $env:UCLOUD_DATA = $data
    $np = Start-Process $nodeExe -ArgumentList 'server.js' -WorkingDirectory $serverDir -WindowStyle Hidden -PassThru
    $sync.NodePid = $np.Id
    Start-Sleep 2
    if ($sync.Cancel) { return }
    Say "Ouverture du tunnel (accès depuis le téléphone)..."
    if (Test-Path $log) { Remove-Item $log -Force }
    $cp = Start-Process $cfExe -ArgumentList 'tunnel','--url','http://localhost:8090','--no-autoupdate','--logfile',$log -WindowStyle Hidden -PassThru
    $sync.CfPid = $cp.Id
    $u = ''
    for ($i = 0; $i -lt 45 -and -not $u -and -not $sync.Cancel; $i++) {
      Start-Sleep 1
      if (Test-Path $log) {
        $c = Get-Content $log -Raw -ErrorAction SilentlyContinue
        if ($c) { $m = [regex]::Match($c, 'https://[a-z0-9-]+\.trycloudflare\.com'); if ($m.Success) { $u = $m.Value } }
      }
    }
    if ($sync.Cancel) { return }
    if (-not $u) { throw "Tunnel indisponible (Cloudflare occupé). Réessaie dans 1 minute. Le serveur marche en local: http://localhost:8090" }
    $sync.Url = $u
    Say "Publication de l'adresse..."
    try {
      $body = @{ key = $key; url = $u } | ConvertTo-Json
      Invoke-RestMethod -Method Post -Uri 'https://ucloud-dl.pages.dev/set' -Body $body -ContentType 'application/json' | Out-Null
      Say "Le téléphone trouve l'adresse tout seul. Garde cette fenêtre ouverte."
    } catch {
      Say "Adresse non publiée (le téléphone ne la trouvera pas tout seul): $($_.Exception.Message)"
    }
    $sync.State = 'running'
  } catch {
    if (-not $sync.Cancel) { $sync.Msg = $_.Exception.Message; $sync.State = 'error' }
  }
}

function Stop-All {
  $sync.Cancel = $true
  foreach ($pidName in @('CfPid', 'NodePid')) {
    $procId = $sync[$pidName]
    if ($procId) { try { Stop-Process -Id $procId -Force -ErrorAction SilentlyContinue } catch {}; $sync[$pidName] = 0 }
  }
  if ($script:ps) { try { $script:ps.Stop() } catch {}; try { $script:ps.Runspace.Close() } catch {}; try { $script:ps.Dispose() } catch {}; $script:ps = $null }
}

$timer = New-Object Windows.Forms.Timer; $timer.Interval = 200
$timer.Add_Tick({
  if ($sync.Msg -ne $script:lastMsg) { $script:lastMsg = $sync.Msg; $msg.Text = $sync.Msg }
  if ($sync.Url -and $ad.Text -ne $sync.Url) { $ad.Text = $sync.Url }
  if ($sync.State -eq 'running' -and -not $b2.Enabled) {
    $st.Text = 'EN MARCHE'; $st.ForeColor = 'LightGreen'; $b2.Enabled = $true; $b1.Enabled = $false
  } elseif ($sync.State -eq 'error' -and -not $b1.Enabled) {
    $st.Text = 'Erreur'; $st.ForeColor = 'Red'; $b1.Enabled = $true; $b2.Enabled = $false
  }
})
$timer.Start()

$b1.Add_Click({
  $b1.Enabled = $false; $st.Text = 'Démarrage...'; $st.ForeColor = 'Orange'; $ad.Text = ''
  Stop-All
  $sync.Msg = ''; $sync.State = 'starting'; $sync.Url = ''; $sync.Cancel = $false; $script:lastMsg = ''
  $rs = [runspacefactory]::CreateRunspace(); $rs.Open()
  $script:ps = [powershell]::Create()
  $script:ps.Runspace = $rs
  [void]$script:ps.AddScript($worker.ToString()).AddParameters(@{ sync = $sync; bin = $bin; data = $data; serverDir = $serverDir; key = $key; log = $log })
  [void]$script:ps.BeginInvoke()
})
$b2.Add_Click({
  Stop-All
  $st.Text = 'Arrêté'; $st.ForeColor = 'Orange'; $ad.Text = ''; $sync.State = 'idle'
  $msg.Text = "Serveur arrêté. Tes fichiers restent dans $data"; $script:lastMsg = $msg.Text
  $b2.Enabled = $false; $b1.Enabled = $true
})
$f.Add_FormClosing({ Stop-All })
[Windows.Forms.Application]::Run($f)

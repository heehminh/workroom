# check-opendata 와 RFP(정보화사업동향) DB 가 떠 있는지 확인하고, 안 떠 있으면 Docker Desktop 과 함께 띄운다.
# Docker 의 wsl-data.tar 가 사라져 Docker 가 켜지지 않으면 파일 보관함에서 받아 되돌린다.
#   (인자 없음)          확인하고 필요하면 복구 (작업 스케줄러가 실행)
#   -Install / -Uninstall 작업 스케줄러에 등록 / 해제
#   -RestoreOnly -WslDir <폴더>  보관함에서 tar 를 받아 넣는 부분만 시험
param(
    [switch]$Install,
    [switch]$Uninstall,
    [switch]$RestoreOnly,
    [string]$WslDir = "$env:LOCALAPPDATA\Programs\DockerDesktop\resources\wsl"
)

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'

$TaskName = 'Workroom-check-opendata'
$Root = Split-Path $PSScriptRoot -Parent
$ComposeFile = Join-Path (Split-Path $Root -Parent) 'check-opendata\docker-compose.yml'
$RfpComposeFile = "$env:USERPROFILE\python-workspace\g2b-rfp\compose.yaml"
$LogFile = Join-Path $Root 'backend\data\check-opendata.log'
$Sites = 'http://127.0.0.1:8000/api/health', 'http://127.0.0.1:8080/'
$VaultPort = if ($env:WORKROOM_PORT) { $env:WORKROOM_PORT } else { 8765 }
$Vault = "http://127.0.0.1:$VaultPort/api/vault"
$TarName = 'wsl-data.tar'
$Tar = Join-Path $WslDir $TarName
$DockerDesktop = "$env:LOCALAPPDATA\Programs\DockerDesktop\Docker Desktop.exe"

function Write-Log([string]$Message) {
    $line = '{0:yyyy-MM-dd HH:mm:ss} {1}' -f (Get-Date), $Message
    Write-Host $line
    if ((Test-Path $LogFile) -and (Get-Item $LogFile).Length -gt 1MB) { Move-Item $LogFile "$LogFile.1" -Force }
    [IO.File]::AppendAllText($LogFile, "$line`r`n", (New-Object Text.UTF8Encoding $false))
}

# 조건이 참이 될 때까지 기다린다. 시간이 다 되면 $false
function Wait-Until([scriptblock]$Condition, [int]$Seconds) {
    $limit = (Get-Date).AddSeconds($Seconds)
    while ($true) {
        if (& $Condition) { return $true }
        if ((Get-Date) -ge $limit) { return $false }
        Start-Sleep -Seconds 3
    }
}

function Test-Sites {
    foreach ($url in $Sites) {
        $code = & curl.exe -s -o NUL -m 5 --noproxy '*' -w '%{http_code}' $url
        if ($code -ne '200') { return $false }
    }
    return $true
}

# docker 는 진행 상황을 stderr 로 내고, 엔진이 이상하면 멈춰 있기도 해서 파일로 받고 시간 제한을 둔다
function Invoke-Docker([string]$Arguments, [int]$Seconds) {
    $exe = (Get-Command docker.exe -ErrorAction SilentlyContinue).Source
    if (-not $exe) { $exe = "$env:LOCALAPPDATA\Programs\DockerDesktop\resources\bin\docker.exe" }
    $out = [IO.Path]::GetTempFileName()
    $err = [IO.Path]::GetTempFileName()
    try {
        $p = Start-Process $exe $Arguments -NoNewWindow -PassThru -RedirectStandardOutput $out -RedirectStandardError $err
        $null = $p.Handle  # 이게 없으면 PowerShell 5.1 에서 ExitCode 가 비어 있다
        if (-not $p.WaitForExit($Seconds * 1000)) {
            $p.Kill()
            return @{ Ok = $false; Text = "$Seconds 초 안에 끝나지 않음" }
        }
        $text = ((Get-Content $out, $err -Encoding UTF8) -join "`n").Trim()
        return @{ Ok = ($p.ExitCode -eq 0); Text = $text }
    } finally {
        Remove-Item $out, $err -Force -ErrorAction SilentlyContinue
    }
}

function Test-Engine { (Invoke-Docker 'version --format {{.Server.Version}}' 15).Ok }

function Test-RfpDb { (Invoke-Docker 'exec rfp-db-1 pg_isready -U rfp -d rfp -h 127.0.0.1' 15).Ok }

# 파일 보관함의 최신 wsl-data.tar 를 받아 내용을 확인한 뒤 Docker 폴더에 넣는다
function Restore-Tar {
    Write-Log "파일 보관함에서 $TarName 을 받습니다."
    $script:items = $null
    # 로그인 직후에는 보관함 서버도 아직 뜨는 중일 수 있다
    $found = Wait-Until { try { $script:items = Invoke-RestMethod "$Vault/items?q=$TarName" -TimeoutSec 5; $true } catch { $false } } 120
    if (-not $found) { throw "파일 보관함 서버($Vault)에 연결할 수 없습니다." }
    $item = $script:items | Where-Object { $_.name -eq $TarName } | Select-Object -First 1
    if (-not $item) { throw "파일 보관함에 $TarName 이 없습니다." }

    $tmp = [IO.Path]::GetTempFileName()
    try {
        Invoke-WebRequest "$Vault/versions/$($item.latest.id)/download" -OutFile $tmp -UseBasicParsing -TimeoutSec 60
        $hash = (Get-FileHash $tmp -Algorithm SHA256).Hash
        if ($hash -ne $item.latest.sha256) { throw "받은 $TarName 의 내용이 보관함과 다릅니다." }
        if (Test-Path $Tar) {
            if ((Get-FileHash $Tar -Algorithm SHA256).Hash -eq $hash) { Write-Log "$TarName 은 이미 보관함과 같습니다."; return }
            Copy-Item $Tar "$Tar.bak" -Force  # Docker 업데이트로 바뀐 파일일 수 있어 남겨 둔다
        }
        Copy-Item $tmp $Tar -Force
        Write-Log "$TarName 을 넣었습니다: $Tar"
    } finally {
        Remove-Item $tmp -Force -ErrorAction SilentlyContinue
    }
}

function Stop-DockerDesktop {
    $procs = Get-Process 'Docker Desktop', 'com.docker.backend', 'com.docker.build' -ErrorAction SilentlyContinue
    if ($procs) {
        Write-Log '응답하지 않는 Docker Desktop 을 종료합니다.'
        $procs | Stop-Process -Force -ErrorAction SilentlyContinue
        Start-Sleep -Seconds 3
    }
}

function Start-Engine {
    if (Test-Engine) { return }
    # 이미 켜져 있거나 켜지는 중이면 잠깐 느린 것일 수 있으니 바로 종료하지 않는다
    if ((Get-Process 'com.docker.backend' -ErrorAction SilentlyContinue) -and (Wait-Until { Test-Engine } 60)) { return }
    if (-not (Test-Path $Tar)) {
        # 파일이 없는 채로 켜면 오류 창만 뜨므로 먼저 되돌린다
        Write-Log "Docker 가 꺼져 있고 $TarName 이 없습니다."
        Stop-DockerDesktop
        Restore-Tar
    }
    Write-Log 'Docker Desktop 을 켭니다.'
    Start-Process $DockerDesktop
    if (Wait-Until { Test-Engine } 300) { return }

    Write-Log "Docker 가 5분 안에 켜지지 않았습니다. $TarName 을 다시 넣고 한 번 더 켭니다."
    Stop-DockerDesktop
    try { Restore-Tar } catch {
        if (-not (Test-Path $Tar)) { throw }
        Write-Log "$($_.Exception.Message) 있던 $TarName 으로 다시 켭니다."
    }
    Start-Process $DockerDesktop
    if (-not (Wait-Until { Test-Engine } 300)) { throw 'Docker Desktop 이 켜지지 않습니다.' }
}

# 하나를 확인하고 안 떠 있으면 띄운다
function Start-Project([string]$Name, [string]$File, [scriptblock]$Test) {
    if (& $Test) { Write-Log "정상: $Name 이(가) 이미 떠 있습니다."; return }
    if (-not (Test-Path $File)) { throw "$File 이 없습니다." }
    # --no-recreate: 떠 있는 컨테이너를 새로 만들면 진행 중인 검토와 저장 전 수정본이 사라진다
    Write-Log "$Name`: docker compose up -d --no-recreate 를 실행합니다."
    $up = Invoke-Docker "compose -f `"$File`" up -d --no-recreate" 900
    if (-not $up.Ok) { throw "docker compose up 실패: $($up.Text)" }
    if (-not (Wait-Until $Test 180)) { throw '컨테이너는 켰지만 응답하지 않습니다.' }
    Write-Log "정상: $Name 을(를) 띄웠습니다."
}

function Invoke-Check {
    if (-not ((Test-Sites) -and (Test-RfpDb))) { Start-Engine }
    # 하나가 실패해도 나머지는 확인한다
    $failed = @()
    try { Start-Project 'check-opendata' $ComposeFile { Test-Sites } } catch { $failed += "check-opendata: $($_.Exception.Message)" }
    try { Start-Project 'RFP DB' $RfpComposeFile { Test-RfpDb } } catch { $failed += "RFP DB: $($_.Exception.Message)" }
    if ($failed) { throw ($failed -join "`n") }
}

if ($Install) {
    $me = "$env:USERDOMAIN\$env:USERNAME"
    # conhost --headless: 창이 뜨지 않게 한다. 창이 보이면 닫는 순간 확인도 중간에 끊긴다.
    # 대신 작업 스케줄러의 결과 코드는 늘 0 이므로 성공·실패는 로그로 본다
    $action = New-ScheduledTaskAction -Execute "$env:SystemRoot\System32\conhost.exe" `
        -Argument "--headless powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$PSCommandPath`"" -WorkingDirectory $Root
    # 밤새 켜 둔 날은 아침에 로그인이 없으므로 09:00 에도 확인한다
    $triggers = (New-ScheduledTaskTrigger -AtLogOn -User $me), (New-ScheduledTaskTrigger -Daily -At '09:00')
    $principal = New-ScheduledTaskPrincipal -UserId $me -LogonType Interactive -RunLevel Limited
    # Priority 4: 기본값(7)이면 여기서 켠 Docker 까지 낮은 우선순위로 돈다
    $settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable `
        -MultipleInstances IgnoreNew -ExecutionTimeLimit (New-TimeSpan -Hours 1) -Priority 4
    Register-ScheduledTask -TaskName $TaskName -Action $action -Trigger $triggers -Principal $principal -Settings $settings `
        -Description 'check-opendata, RFP DB 확인·복구 (csv-viewer\scripts\check-opendata.ps1)' -Force | Out-Null
    Write-Host "등록했습니다: $TaskName (로그인할 때, 매일 09:00)"
    exit 0
}
if ($Uninstall) {
    if (Get-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue) {
        Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false
        Write-Host "해제했습니다: $TaskName"
    } else { Write-Host '등록되어 있지 않습니다.' }
    exit 0
}

try {
    if ($RestoreOnly) { Restore-Tar } else { Invoke-Check }
    exit 0
} catch {
    $reason = $_.Exception.Message
    Write-Log "실패: $reason"
    if (-not $RestoreOnly) {
        # 48 = 경고 아이콘, 4096 = 항상 위. 10분 뒤 저절로 닫힌다
        $null = (New-Object -ComObject WScript.Shell).Popup("$reason`n`n로그: $LogFile", 600, 'check-opendata / RFP DB 실행 실패', 48 + 4096)
    }
    exit 1
}

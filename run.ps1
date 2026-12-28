$ErrorActionPreference = "Stop"

Write-Host "========================================================" -ForegroundColor Green
Write-Host "       Starting ApplyZen AI Career Operating System      " -ForegroundColor Green
Write-Host "========================================================" -ForegroundColor Green

$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
$BackendDir = Join-Path $Root "backend"
$FrontendDir = Join-Path $Root "frontend"
$PythonExe = Join-Path $BackendDir ".venv\Scripts\python.exe"

if (-not (Test-Path $PythonExe)) {
    Write-Host "Backend venv python not found at: $PythonExe" -ForegroundColor Red
    exit 1
}

Write-Host "`n[1/2] Starting FastAPI Backend on http://127.0.0.1:8000 ..." -ForegroundColor Cyan
Write-Host "[2/2] Starting React + Vite Frontend on http://127.0.0.1:5173 ..." -ForegroundColor Magenta
Write-Host "`nFrontend URL: http://127.0.0.1:5173" -ForegroundColor Yellow
Write-Host "Backend Docs: http://127.0.0.1:8000/docs" -ForegroundColor Yellow
Write-Host "Press Ctrl+C to stop both servers.`n" -ForegroundColor DarkGray

$backendPidFile = [System.IO.Path]::GetTempFileName()
$frontendPidFile = [System.IO.Path]::GetTempFileName()

$backendJob = Start-Job -ScriptBlock {
    param($dir, $python, $pidFile)
    Set-Location $dir
    $env:PYTHONUNBUFFERED = "1"
    $psi = New-Object System.Diagnostics.ProcessStartInfo
    $psi.FileName = $python
    $psi.Arguments = "-m uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload"
    $psi.WorkingDirectory = $dir
    $psi.UseShellExecute = $false
    $psi.CreateNoWindow = $true
    $psi.RedirectStandardOutput = $true
    $psi.RedirectStandardError = $true
    $psi.EnvironmentVariables["PYTHONUNBUFFERED"] = "1"
    $proc = [System.Diagnostics.Process]::Start($psi)
    Set-Content -Path $pidFile -Value $proc.Id -Encoding ASCII
    $outTask = $proc.StandardOutput.ReadLineAsync()
    $errTask = $proc.StandardError.ReadLineAsync()
    $outDone = $false
    $errDone = $false
    while (-not $proc.HasExited -or -not $outDone -or -not $errDone) {
        if (-not $outDone -and $outTask.IsCompleted) {
            $line = $outTask.Result
            if ($null -ne $line) {
                Write-Output $line
                $outTask = $proc.StandardOutput.ReadLineAsync()
            } else {
                $outDone = $true
            }
        }
        if (-not $errDone -and $errTask.IsCompleted) {
            $line = $errTask.Result
            if ($null -ne $line) {
                Write-Output $line
                $errTask = $proc.StandardError.ReadLineAsync()
            } else {
                $errDone = $true
            }
        }
        Start-Sleep -Milliseconds 50
    }
} -ArgumentList $BackendDir, $PythonExe, $backendPidFile

$frontendJob = Start-Job -ScriptBlock {
    param($dir, $pidFile)
    Set-Location $dir
    $psi = New-Object System.Diagnostics.ProcessStartInfo
    $psi.FileName = "cmd.exe"
    $psi.Arguments = "/c npm run dev"
    $psi.WorkingDirectory = $dir
    $psi.UseShellExecute = $false
    $psi.CreateNoWindow = $true
    $psi.RedirectStandardOutput = $true
    $psi.RedirectStandardError = $true
    $proc = [System.Diagnostics.Process]::Start($psi)
    Set-Content -Path $pidFile -Value $proc.Id -Encoding ASCII
    $outTask = $proc.StandardOutput.ReadLineAsync()
    $errTask = $proc.StandardError.ReadLineAsync()
    $outDone = $false
    $errDone = $false
    while (-not $proc.HasExited -or -not $outDone -or -not $errDone) {
        if (-not $outDone -and $outTask.IsCompleted) {
            $line = $outTask.Result
            if ($null -ne $line) {
                Write-Output $line
                $outTask = $proc.StandardOutput.ReadLineAsync()
            } else {
                $outDone = $true
            }
        }
        if (-not $errDone -and $errTask.IsCompleted) {
            $line = $errTask.Result
            if ($null -ne $line) {
                Write-Output $line
                $errTask = $proc.StandardError.ReadLineAsync()
            } else {
                $errDone = $true
            }
        }
        Start-Sleep -Milliseconds 50
    }
} -ArgumentList $FrontendDir, $frontendPidFile

try {
    while ($true) {
        Receive-Job -Job $backendJob 2>&1 | ForEach-Object {
            Write-Host "[BACKEND]  $_" -ForegroundColor Cyan
        }
        Receive-Job -Job $frontendJob 2>&1 | ForEach-Object {
            Write-Host "[FRONTEND] $_" -ForegroundColor Magenta
        }
        if ($backendJob.State -notin @('Running', 'NotStarted') -and $frontendJob.State -notin @('Running', 'NotStarted')) {
            break
        }
        Start-Sleep -Milliseconds 150
    }
} finally {
    Write-Host "`nStopping ApplyZen servers..." -ForegroundColor Yellow
    foreach ($pf in @($backendPidFile, $frontendPidFile)) {
        if (Test-Path $pf) {
            $procId = (Get-Content -Path $pf -Raw -ErrorAction SilentlyContinue)
            if ($procId -and $procId.Trim() -match '^\d+$') {
                & taskkill /PID $procId.Trim() /T /F *> $null
            }
            Remove-Item -Path $pf -Force -ErrorAction SilentlyContinue
        }
    }
    Stop-Job -Job $backendJob, $frontendJob -ErrorAction SilentlyContinue
    Remove-Job -Job $backendJob, $frontendJob -Force -ErrorAction SilentlyContinue
    Write-Host "Both servers stopped." -ForegroundColor Green
}

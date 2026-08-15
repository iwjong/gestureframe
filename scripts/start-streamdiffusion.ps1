[CmdletBinding()]
param(
    [string]$StreamDiffusionRoot = $env:STREAMDIFFUSION_ROOT,
    [ValidateRange(1, 65535)]
    [int]$Port = 7860
)

$ErrorActionPreference = "Stop"
if ([string]::IsNullOrWhiteSpace($StreamDiffusionRoot)) {
    throw "Set STREAMDIFFUSION_ROOT or use -StreamDiffusionRoot."
}

$root = (Resolve-Path -LiteralPath $StreamDiffusionRoot -ErrorAction Stop).Path
$demo = Join-Path $root "demo\realtime-img2img"
$python = @(
    (Join-Path $root "venv\Scripts\python.exe"),
    (Join-Path $root ".venv\Scripts\python.exe")
) | Where-Object { Test-Path -LiteralPath $_ } | Select-Object -First 1

if (-not $python) {
    throw "No virtual-environment Python was found below $root."
}
if (-not (Test-Path -LiteralPath (Join-Path $demo "main.py"))) {
    throw "The realtime-img2img demo was not found below $root."
}
if (-not (Test-Path -LiteralPath (Join-Path $demo "frontend\public\index.html"))) {
    throw "Build the realtime-img2img frontend before you start the server."
}

& $python -c "import torch, streamdiffusion, fastapi, uvicorn; assert torch.cuda.is_available(), 'CUDA is unavailable'; print(torch.cuda.get_device_name(0))"
if ($LASTEXITCODE -ne 0) {
    throw "The StreamDiffusion preflight failed."
}

Push-Location $demo
try {
    & $python main.py --host 127.0.0.1 --port $Port --acceleration none --quiet
    if ($LASTEXITCODE -ne 0) { throw "StreamDiffusion stopped with code $LASTEXITCODE." }
}
finally {
    Pop-Location
}

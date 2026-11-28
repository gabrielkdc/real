$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$repoRoot = Split-Path $PSScriptRoot -Parent
$cacheDir = Join-Path $repoRoot '.model-cache'
$assetDir = Join-Path $repoRoot 'android/app/src/main/assets/si'
$libDir = Join-Path $repoRoot 'android/app/libs'
New-Item -ItemType Directory -Force $cacheDir, $assetDir, $libDir | Out-Null

function Get-VerifiedFile($Url, $Destination, $Sha256) {
    if (!(Test-Path -LiteralPath $Destination)) {
        Write-Host "Downloading $([IO.Path]::GetFileName($Destination))"
        Invoke-WebRequest -Uri $Url -OutFile "$Destination.partial" -UseBasicParsing
        Move-Item -LiteralPath "$Destination.partial" -Destination $Destination -Force
    }
    if ($Sha256 -and (Get-FileHash -LiteralPath $Destination -Algorithm SHA256).Hash.ToLowerInvariant() -ne $Sha256) {
        throw "Checksum mismatch: $Destination"
    }
}

Get-VerifiedFile 'https://github.com/k2-fsa/sherpa-onnx/releases/download/v2.0.3/sherpa-onnx-2.0.3.aar' (Join-Path $libDir 'sherpa-onnx-2.0.3.aar') '4c766e2e74c9d33d595338c21fe3b305c73ba45d47e96a235675c33142a2ec50'
Get-VerifiedFile 'https://huggingface.co/csukuangfj/speaker-embedding-models/resolve/8be2a75/3dspeaker_speech_campplus_sv_en_voxceleb_16k.onnx' (Join-Path $assetDir 'campplus.onnx') '357a834f702b80161e5b981182c038e18553c1f2ca752ed6cec2052365d4129b'
$voskZip = Join-Path $cacheDir 'vosk-model-small-es-0.42.zip'
Get-VerifiedFile 'https://alphacephei.com/vosk/models/vosk-model-small-es-0.42.zip' $voskZip '09b239888f633ef2f0b4e09736e3d9936acfd810bc65d53fad45261762c6511f'
if (!(Test-Path (Join-Path $assetDir 'vosk/.installed'))) {
    Expand-Archive -LiteralPath $voskZip -DestinationPath $cacheDir -Force
    $voskDir = Join-Path $assetDir 'vosk'
    New-Item -ItemType Directory -Force $voskDir | Out-Null
    Get-ChildItem -LiteralPath (Join-Path $cacheDir 'vosk-model-small-es-0.42') | Copy-Item -Destination $voskDir -Recurse -Force
    Set-Content -LiteralPath (Join-Path $voskDir '.installed') -Value 'vosk-model-small-es-0.42'
}
Write-Host 'SI models and native runtime are ready. No runtime downloads are required.'


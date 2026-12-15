param(
    [string]$Version = "2.0.0.0",
    [string]$Publisher = "CN=Zuri",
    [string]$PfxPath = "",
    [string]$PfxPassword = ""
)

$ErrorActionPreference = "Stop"

$RepoRoot = Split-Path -Parent $PSScriptRoot
$ExePath = Join-Path $RepoRoot "target\release\zuri.exe"
if (-not (Test-Path $ExePath)) {
    throw "Release binary not found at $ExePath. Run 'npm run tauri -- build --no-bundle' first."
}

$SourceIcon = Join-Path $RepoRoot "src-tauri\icons\icon.png"
if (-not (Test-Path $SourceIcon)) {
    $SourceIcon = Join-Path $RepoRoot "src-tauri\icons\128x128@2x.png"
}

$KitBinRoot = "C:\Program Files (x86)\Windows Kits\10\bin"
$MakeAppx = Get-ChildItem -Path $KitBinRoot -Filter "makeappx.exe" -Recurse |
    Where-Object { $_.FullName -match "\\x64\\" } |
    Sort-Object FullName -Descending |
    Select-Object -First 1 -ExpandProperty FullName
$SignTool = Get-ChildItem -Path $KitBinRoot -Filter "signtool.exe" -Recurse |
    Where-Object { $_.FullName -match "\\x64\\" } |
    Sort-Object FullName -Descending |
    Select-Object -First 1 -ExpandProperty FullName

if (-not $MakeAppx) { throw "makeappx.exe (x64) not found under $KitBinRoot" }
if (-not $SignTool) { throw "signtool.exe (x64) not found under $KitBinRoot" }

$StagingDir = Join-Path $RepoRoot "target\msix\staging"
$AssetsDir = Join-Path $StagingDir "Assets"
if (Test-Path $StagingDir) { Remove-Item $StagingDir -Recurse -Force }
New-Item -ItemType Directory -Path $AssetsDir -Force | Out-Null

Copy-Item $ExePath (Join-Path $StagingDir "zuri.exe")

Add-Type -AssemblyName System.Drawing
function Save-ResizedPng {
    param([string]$Src, [string]$Dst, [int]$Width, [int]$Height)
    $srcImg = [System.Drawing.Image]::FromFile($Src)
    try {
        $bmp = New-Object System.Drawing.Bitmap($Width, $Height)
        try {
            $g = [System.Drawing.Graphics]::FromImage($bmp)
            try {
                $g.Clear([System.Drawing.Color]::Transparent)
                $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
                $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
                $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
                $side = [Math]::Min($Width, $Height)
                $x = [int](($Width - $side) / 2)
                $y = [int](($Height - $side) / 2)
                $g.DrawImage($srcImg, $x, $y, $side, $side)
            } finally { $g.Dispose() }
            $bmp.Save($Dst, [System.Drawing.Imaging.ImageFormat]::Png)
        } finally { $bmp.Dispose() }
    } finally { $srcImg.Dispose() }
}

Save-ResizedPng $SourceIcon (Join-Path $AssetsDir "StoreLogo.png") 50 50
Save-ResizedPng $SourceIcon (Join-Path $AssetsDir "Square44x44Logo.png") 44 44
Save-ResizedPng $SourceIcon (Join-Path $AssetsDir "Square150x150Logo.png") 150 150
Save-ResizedPng $SourceIcon (Join-Path $AssetsDir "Wide310x150Logo.png") 310 150

$Manifest = @"
<?xml version="1.0" encoding="utf-8"?>
<Package
  xmlns="http://schemas.microsoft.com/appx/manifest/foundation/windows10"
  xmlns:uap="http://schemas.microsoft.com/appx/manifest/uap/windows10"
  xmlns:rescap="http://schemas.microsoft.com/appx/manifest/foundation/windows10/restrictedcapabilities"
  IgnorableNamespaces="uap rescap">
  <Identity
    Name="io.zuri.desktop"
    Publisher="$Publisher"
    Version="$Version"
    ProcessorArchitecture="x64" />
  <Properties>
    <DisplayName>ZURI</DisplayName>
    <PublisherDisplayName>Zuri Contributors</PublisherDisplayName>
    <Logo>Assets\StoreLogo.png</Logo>
  </Properties>
  <Dependencies>
    <TargetDeviceFamily Name="Windows.Desktop" MinVersion="10.0.17763.0" MaxVersionTested="10.0.26100.0" />
  </Dependencies>
  <Resources>
    <Resource Language="en-us" />
  </Resources>
  <Applications>
    <Application Id="Zuri" Executable="zuri.exe" EntryPoint="Windows.FullTrustApplication">
      <uap:VisualElements
        DisplayName="ZURI"
        Description="Local smart lighting controller"
        BackgroundColor="transparent"
        Square150x150Logo="Assets\Square150x150Logo.png"
        Square44x44Logo="Assets\Square44x44Logo.png">
        <uap:DefaultTile Wide310x150Logo="Assets\Wide310x150Logo.png" />
      </uap:VisualElements>
    </Application>
  </Applications>
  <Capabilities>
    <rescap:Capability Name="runFullTrust" />
  </Capabilities>
</Package>
"@

$ManifestPath = Join-Path $StagingDir "AppxManifest.xml"
[System.IO.File]::WriteAllText($ManifestPath, $Manifest, (New-Object System.Text.UTF8Encoding($false)))

$OutDir = Join-Path $RepoRoot "installer"
New-Item -ItemType Directory -Path $OutDir -Force | Out-Null
$MsixPath = Join-Path $OutDir "Zuri_${Version}_x64.msix"

& $MakeAppx pack /d $StagingDir /p $MsixPath /o
if ($LASTEXITCODE -ne 0) { throw "makeappx.exe failed with exit code $LASTEXITCODE" }

if (-not $PfxPath) {
    $CertDir = Join-Path $RepoRoot "target\msix"
    $PfxPath = Join-Path $CertDir "ZuriDev.pfx"
    $CerPath = Join-Path $OutDir "Zuri.cer"
    $PfxPassword = "zuri-dev-msix"
    $SecPass = ConvertTo-SecureString -String $PfxPassword -Force -AsPlainText

    $cert = New-SelfSignedCertificate `
        -Type Custom `
        -Subject $Publisher `
        -KeyUsage DigitalSignature `
        -FriendlyName "Zuri Dev MSIX Signing" `
        -CertStoreLocation "Cert:\CurrentUser\My" `
        -TextExtension @("2.5.29.37={text}1.3.6.1.5.5.7.3.3", "2.5.29.19={text}")

    Export-PfxCertificate -Cert $cert -FilePath $PfxPath -Password $SecPass | Out-Null
    Export-Certificate -Cert $cert -FilePath $CerPath | Out-Null
    Remove-Item "Cert:\CurrentUser\My\$($cert.Thumbprint)" -Force
}

& $SignTool sign /fd SHA256 /f $PfxPath /p $PfxPassword $MsixPath
if ($LASTEXITCODE -ne 0) { throw "signtool.exe failed with exit code $LASTEXITCODE" }

Write-Host "Created signed MSIX: $MsixPath"

$ErrorActionPreference = "Stop"

$hostName = "com.youtube_control.host"
$hostDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$batPath = Join-Path $hostDir "yt_control_host.bat"
$manifestPath = Join-Path $hostDir "$hostName.json"

# Authorized permanent extension IDs (derived from manifest.json RSA-2048 public keys)
$allowedOrigins = @(
  "chrome-extension://cbhdekpkhhfagnebadnhmbdnfeadbfoj/",
  "chrome-extension://ebikgkikmmddgaghihfknanpehggkgpb/"
)

$manifest = @{
  name = $hostName
  description = "YouTube Control local yt-dlp downloader host"
  path = $batPath
  type = "stdio"
  allowed_origins = $allowedOrigins
} | ConvertTo-Json -Depth 4

Set-Content -Path $manifestPath -Value $manifest -Encoding UTF8

$regPaths = @(
  "HKCU:\Software\Google\Chrome\NativeMessagingHosts\$hostName",
  "HKCU:\Software\Microsoft\Edge\NativeMessagingHosts\$hostName",
  "HKCU:\Software\BraveSoftware\Brave-Browser\NativeMessagingHosts\$hostName"
)

foreach ($regBase in $regPaths) {
  New-Item -Path $regBase -Force | Out-Null
  Set-ItemProperty -Path $regBase -Name "(Default)" -Value $manifestPath
}

Write-Output "Installed $hostName for Chrome, Edge, and Brave (per-user, no admin required)."

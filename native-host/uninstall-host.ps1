$ErrorActionPreference = "Stop"

$hostName = "com.youtube_control.host"
$hostDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$manifestPath = Join-Path $hostDir "$hostName.json"

$regPaths = @(
  "HKCU:\Software\Google\Chrome\NativeMessagingHosts\$hostName",
  "HKCU:\Software\Microsoft\Edge\NativeMessagingHosts\$hostName",
  "HKCU:\Software\BraveSoftware\Brave-Browser\NativeMessagingHosts\$hostName"
)

foreach ($regBase in $regPaths) {
  if (Test-Path $regBase) {
    Remove-Item -Path $regBase -Recurse -Force
  }
}

if (Test-Path $manifestPath) {
  Remove-Item -Path $manifestPath -Force
}

Write-Output "Uninstalled $hostName from Chrome, Edge, and Brave."

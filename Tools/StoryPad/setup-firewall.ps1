# Allow the iPad to reach StoryPad on the local network.
# Run this once in an elevated PowerShell ("Run as Administrator").
#
#   powershell -ExecutionPolicy Bypass -File .\setup-firewall.ps1
#
# It only opens the TCP ports StoryPad may use, and only on the Private
# network profile (home / work Wi-Fi). No port is opened to the internet.

param(
    [int]$BasePort = 4321,
    [int]$Count = 10
)

$ErrorActionPreference = 'Stop'

$identity = [Security.Principal.WindowsIdentity]::GetCurrent()
$principal = New-Object Security.Principal.WindowsPrincipal($identity)
if (-not $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
    Write-Error 'Please run this script in an elevated PowerShell (Run as Administrator).'
}

$name = 'StoryPad (LAN)'
$lastPort = $BasePort + $Count - 1

Get-NetFirewallRule -DisplayName $name -ErrorAction SilentlyContinue | Remove-NetFirewallRule

New-NetFirewallRule `
    -DisplayName $name `
    -Description 'Allow StoryPad markdown editor on the local network' `
    -Direction Inbound `
    -Action Allow `
    -Protocol TCP `
    -LocalPort ($BasePort..$lastPort) `
    -Profile Private | Out-Null

Write-Host "OK: inbound TCP $BasePort-$lastPort allowed on the Private profile."
Write-Host "If your Wi-Fi is marked as Public in Windows, change it to Private first."

param([Parameter(Mandatory = $true)][string]$OutFile)

$ErrorActionPreference = 'SilentlyContinue'
$result = @{ installed = @(); shortcuts = @(); running = @(); appPaths = @() }

$paths = @(
  'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\*',
  'HKLM:\SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall\*',
  'HKCU:\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\*'
)
foreach ($p in $paths) {
  Get-ItemProperty $p | ForEach-Object {
    if ($_.DisplayName) {
      $result.installed += [pscustomobject]@{
        name            = [string]$_.DisplayName
        icon            = [string]$_.DisplayIcon
        location        = [string]$_.InstallLocation
        uninstall       = [string]$_.UninstallString
        publisher       = [string]$_.Publisher
        systemComponent = [int]$_.SystemComponent
        releaseType     = [string]$_.ReleaseType
        parentKey       = [string]$_.ParentKeyName
      }
    }
  }
}

$shell = New-Object -ComObject WScript.Shell
$dirs = @(
  (Join-Path $env:ProgramData 'Microsoft\Windows\Start Menu\Programs'),
  (Join-Path $env:APPDATA 'Microsoft\Windows\Start Menu\Programs')
)
foreach ($d in $dirs) {
  Get-ChildItem -Path $d -Recurse -Filter *.lnk | ForEach-Object {
    $sc = $shell.CreateShortcut($_.FullName)
    if ($sc.TargetPath) {
      $desc = ''
      if ($sc.TargetPath -match '\.exe$') {
        $desc = [string](Get-Item $sc.TargetPath).VersionInfo.FileDescription
      }
      $result.shortcuts += [pscustomobject]@{
        name   = [string]$_.BaseName
        target = [string]$sc.TargetPath
        args   = [string]$sc.Arguments
        desc   = $desc
      }
    }
  }
}

Get-Process | Where-Object { $_.MainWindowTitle -ne '' -and $_.Path } | ForEach-Object {
  $desc = ''
  $product = ''
  try {
    $vi = (Get-Item $_.Path).VersionInfo
    $desc = [string]$vi.FileDescription
    $product = [string]$vi.ProductName
  } catch {}
  $result.running += [pscustomobject]@{
    process = [string]$_.ProcessName
    path    = [string]$_.Path
    title   = [string]$_.MainWindowTitle
    desc    = $desc
    product = $product
  }
}

foreach ($root in @(
  'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths',
  'HKLM:\SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\App Paths',
  'HKCU:\SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths'
)) {
  Get-ChildItem $root | ForEach-Object {
    $v = (Get-ItemProperty $_.PSPath).'(default)'
    if ($v) {
      $result.appPaths += [pscustomobject]@{
        name = [string]$_.PSChildName
        path = [string]$v
      }
    }
  }
}

$json = $result | ConvertTo-Json -Depth 4 -Compress
[System.IO.File]::WriteAllText($OutFile, $json, (New-Object System.Text.UTF8Encoding($false)))

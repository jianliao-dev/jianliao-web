# Run from PowerShell 7 on Windows x64 with the .NET Framework 4.8 runtime.
param([string]$OutputDirectory = (Join-Path $PSScriptRoot '..\..\dist-desktop'))
$ErrorActionPreference = 'Stop'
$version = '1.0.4402.50'
$root = (Resolve-Path "$PSScriptRoot/../..").Path
$compiler = Join-Path $env:WINDIR 'Microsoft.NET/Framework64/v4.0.30319/csc.exe'
$nuget = if ($env:NUGET_PACKAGES) { $env:NUGET_PACKAGES } else { Join-Path $HOME '.nuget/packages' }
$sdk = Join-Path $nuget "microsoft.web.webview2/$version"
if (!(Test-Path "$sdk/lib/net462/Microsoft.Web.WebView2.Core.dll")) {
    dotnet restore "$PSScriptRoot/WebView2.csproj" --packages $nuget
    if ($LASTEXITCODE) { throw 'SDK restore failed' }
}
$null = New-Item -ItemType Directory -Force -Path $OutputDirectory
$base = Join-Path $OutputDirectory ('build-' + [guid]::NewGuid().ToString('N'))
$target = Join-Path $base 'Jianliao'
$null = New-Item -ItemType Directory -Path $target
$core = 'Microsoft.Web.WebView2.Core.dll'
$forms = 'Microsoft.Web.WebView2.WinForms.dll'
Copy-Item "$sdk/lib/net462/$core","$sdk/lib/net462/$forms","$sdk/runtimes/win-x64/native/WebView2Loader.dll" $target
Copy-Item "$sdk/LICENSE.txt" "$target/WebView2-LICENSE.txt"
Copy-Item "$sdk/NOTICE.txt" "$target/WebView2-NOTICE.txt"
Copy-Item "$root/LICENSE","$PSScriptRoot/README.md" $target
& $compiler /nologo /target:winexe /platform:x64 /optimize+ /codepage:65001 /utf8output /warnaserror+ "/win32icon:$root\public\logo.ico" "/win32manifest:$PSScriptRoot\app.manifest" "/out:$target\Jianliao.exe" "/reference:$target\$core" "/reference:$target\$forms" /reference:System.Windows.Forms.dll /reference:System.Drawing.dll "$PSScriptRoot\Jianliao.cs"
if ($LASTEXITCODE) { throw 'Windows build failed' }
$zip = Join-Path $OutputDirectory 'Jianliao-Desktop-1.3.1-win-x64.zip'
Compress-Archive -Path $target -DestinationPath $zip -Force
Get-FileHash -LiteralPath $zip -Algorithm SHA256 | Format-List Hash,Path

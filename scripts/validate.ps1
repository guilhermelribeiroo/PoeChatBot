param([switch]$SkipWeb)
$ErrorActionPreference = 'Stop'

function Step($name, [scriptblock]$cmd) {
  Write-Host "`n== $name ==" -ForegroundColor Cyan
  & $cmd
  if ($LASTEXITCODE -ne 0) { Write-Host "FAILED: $name" -ForegroundColor Red; exit 1 }
}

Step 'build'              { dotnet build --nologo -warnaserror }
Step 'unit tests'         { dotnet test tests/PoeChatBot.UnitTests --nologo --no-build }
Step 'architecture tests' { dotnet test tests/PoeChatBot.ArchitectureTests --nologo --no-build }

if (-not $SkipWeb) {
  Push-Location web
  try {
    Step 'web lint'  { npm run lint }
    Step 'web build' { npm run build }
    Step 'web test'  { npm test -- --run }   # ajuste para o modo não-watch do seu runner
  } finally { Pop-Location }
}
Write-Host "`nAll checks passed." -ForegroundColor Green
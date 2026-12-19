param(
  [string]$DatabaseName = "gmbk_db",
  [string]$PgUser = "postgres",
  [string]$PgHost = "localhost",
  [int]$PgPort = 5432,
  [string]$BackupDir = ".\backups"
)

if (-not (Test-Path $BackupDir)) {
  New-Item -ItemType Directory -Path $BackupDir | Out-Null
}

$timestamp = Get-Date -Format "yyyyMMdd_HHmmss"
$outFile = Join-Path $BackupDir "${DatabaseName}_${timestamp}.sql"

$pgDump = "C:\Program Files\PostgreSQL\17\bin\pg_dump.exe"
if (-not (Test-Path $pgDump)) {
  $pgDump = "pg_dump"
}

& $pgDump -h $PgHost -p $PgPort -U $PgUser -F p -f $outFile $DatabaseName
if ($LASTEXITCODE -eq 0) {
  Write-Host "Backup created: $outFile"
} else {
  Write-Error "Database backup failed with exit code $LASTEXITCODE"
}

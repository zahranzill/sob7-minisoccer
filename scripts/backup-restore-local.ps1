param(
  [Parameter(Mandatory = $true)]
  [ValidateSet('backup', 'restore')]
  [string]$Action,

  [string]$Container = 'sob7-postgres',
  [string]$DbUser = 'sob7',
  [string]$DbName = 'sob7_mini_soccer',
  [string]$BackupFile = 'backups/sob7_local.dump'
)

$ErrorActionPreference = 'Stop'

if (-not (Get-Command docker -ErrorAction SilentlyContinue)) {
  Write-Error 'Docker tidak ditemukan di mesin ini. Jalankan PostgreSQL/Docker lokal terlebih dahulu.'
}

$backupDir = Split-Path -Parent $BackupFile
if ($backupDir -and -not (Test-Path $backupDir)) {
  New-Item -ItemType Directory -Path $backupDir -Force | Out-Null
}

if ($Action -eq 'backup') {
  Write-Host "Membuat cadangan database $DbName ke $BackupFile ..."
  docker exec $Container pg_dump -U $DbUser -d $DbName -Fc -f /tmp/sob7_local.dump
  docker cp "${Container}:/tmp/sob7_local.dump" $BackupFile
  Write-Host "Backup selesai: $BackupFile"
}
elseif ($Action -eq 'restore') {
  if (-not (Test-Path $BackupFile)) {
    Write-Error "File backup tidak ditemukan: $BackupFile"
  }
  Write-Host "Memulihkan database $DbName dari $BackupFile ..."
  docker cp $BackupFile "${Container}:/tmp/sob7_local.dump"
  docker exec $Container pg_restore -U $DbUser -d $DbName --clean --if-exists --no-owner /tmp/sob7_local.dump
  Write-Host 'Memeriksa integritas jumlah baris utama setelah restore:'
  docker exec $Container psql -U $DbUser -d $DbName -c "SELECT (SELECT count(*) FROM users) AS users, (SELECT count(*) FROM bookings) AS bookings, (SELECT count(*) FROM payments) AS payments, (SELECT count(*) FROM audit_logs) AS audit_logs;"
}

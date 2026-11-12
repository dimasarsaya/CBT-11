<#
.SYNOPSIS
  Membuat akun siswa di Supabase Auth secara massal (Admin API).

.DESCRIPTION
  CSV masukan  : NIS,Nama,Kelas     (baris pertama = header)
  CSV keluaran : akun-siswa-<waktu>.csv  (NIS, Nama, Kelas, Email, Password, Status)

  Setiap akun dibuat dengan:
    email    = <NIS>@<Domain>      (email internal, tidak perlu inbox sungguhan)
    password = acak 8 karakter
    metadata = nama_lengkap, nomor_induk, kelas_id
  Trigger handle_new_user() otomatis mengisi tabel public.profiles.

  PENTING:
  - Script ini memakai SERVICE KEY. Jalankan hanya di komputer Anda.
    Jangan pernah menaruh key ini di folder cbt/ atau mengirimnya ke siapa pun.
  - Bisa dijalankan berulang. Akun yang sudah ada akan dilewati
    (status "SUDAH ADA"), jadi tidak ada duplikat.

.EXAMPLE
  .\import-siswa.ps1 -ProjectUrl "https://xxxx.supabase.co" `
                     -ServiceKey "sb_secret_xxxx" `
                     -Csv ".\siswa.csv" -DryRun

.EXAMPLE
  .\import-siswa.ps1 -ProjectUrl "https://xxxx.supabase.co" `
                     -ServiceKey "sb_secret_xxxx" `
                     -Csv ".\siswa.csv"
#>

[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)][string]$ProjectUrl,
    [string]$ServiceKey,
    [string]$KeyFile,
    [Parameter(Mandatory = $true)][string]$Csv,
    [string]$Domain = "siswa.sekolah.id",
    [switch]$DryRun,
    [int]$DelayMs = 120
)

$ErrorActionPreference = "Stop"
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

# ---------------------------------------------------------------------------
#  Key: ambil dari -ServiceKey atau -KeyFile, lalu bersihkan
# ---------------------------------------------------------------------------
if ($KeyFile) {
    if (-not (Test-Path $KeyFile)) { throw "File key tidak ditemukan: $KeyFile" }
    $ServiceKey = Get-Content -Path $KeyFile -Raw
}

if (-not $ServiceKey) {
    throw "Key belum diisi. Pakai -ServiceKey ""sb_secret_..."" atau -KeyFile .\secret.txt"
}

# Buang spasi, baris baru, dan tanda kutip yang ikut ter-paste.
# Karakter ini tidak pernah ada di dalam key, tapi sering terbawa dari clipboard.
$ServiceKey = ($ServiceKey -replace "\s", "").Trim('"', "'")

if ($ServiceKey.Length -lt 20) {
    throw "Key terlalu pendek ($($ServiceKey.Length) karakter). Kemungkinan terpotong saat menyalin."
}

# ---------------------------------------------------------------------------
#  Helper
# ---------------------------------------------------------------------------
$ProjectUrl = $ProjectUrl.TrimEnd("/")

$headers = @{
    "apikey"        = $ServiceKey
    "Authorization" = "Bearer $ServiceKey"
    "Content-Type"  = "application/json"
}

# PENTING: PowerShell 5.1 mengirim User-Agent "Mozilla/5.0 ... WindowsPowerShell/5.1".
# Supabase menganggap itu browser, lalu menolak secret key dengan
# "Forbidden use of secret API key in browser". Ganti dengan UA non-browser.
$headers["User-Agent"] = "import-siswa/1.0 (PowerShell)"

# Jaga-jaga: publishable key tidak bisa dipakai untuk Admin API
if ($ServiceKey.Trim().StartsWith("sb_publishable_")) {
    throw "Key yang dipakai adalah PUBLISHABLE key. Skrip ini butuh secret key (sb_secret_...) atau service_role dari Settings > API Keys."
}

function New-Password {
    # Tanpa karakter ambigu: O, 0, I, 1, l
    $charset = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789"
    -join (1..8 | ForEach-Object { $charset[(Get-Random -Maximum $charset.Length)] })
}

function Get-StatusCode($exception) {
    try {
        if ($exception.Response -and $exception.Response.StatusCode) {
            return [int]$exception.Response.StatusCode
        }
    } catch { }
    return $null
}

function Get-ErrorDetail($err) {
    $detail = ""

    # PowerShell 5.1 & 7: body respons tersimpan di ErrorRecord.ErrorDetails
    try {
        if ($err.ErrorDetails -and $err.ErrorDetails.Message) {
            $detail = $err.ErrorDetails.Message
        }
    } catch { }

    # Cadangan: baca stream respons
    if (-not $detail) {
        try {
            $response = $err.Exception.Response
            if ($response) {
                $stream = $response.GetResponseStream()
                if ($stream) {
                    $reader = New-Object System.IO.StreamReader($stream)
                    $detail = $reader.ReadToEnd()
                }
            }
        } catch { }
    }

    if (-not $detail -and $err.Exception) { $detail = $err.Exception.Message }

    return (($detail -replace "\s+", " ").Trim())
}

function Invoke-Api {
    param([string]$Method, [string]$Uri, [string]$Body)

    try {
        if ($Body) {
            return Invoke-RestMethod -Method $Method -Uri $Uri -Headers $headers -Body $Body
        }
        return Invoke-RestMethod -Method $Method -Uri $Uri -Headers $headers
    } catch {
        $status = Get-StatusCode $_.Exception
        $detail = Get-ErrorDetail $_
        $kode = if ($status) { "HTTP $status" } else { "gagal koneksi" }
        throw [System.Exception]::new("$kode - $detail")
    }
}

Write-Host "Project : $ProjectUrl"
Write-Host "Domain  : @$Domain"
Write-Host "CSV     : $Csv"
# Sidik jari key: cukup untuk memastikan key mana yang dipakai, tanpa membocorkannya.
$awalKey = $ServiceKey.Substring(0, [Math]::Min(10, $ServiceKey.Length))
$akhirKey = $ServiceKey.Substring($ServiceKey.Length - 4)
Write-Host "Key     : $awalKey...$akhirKey ($($ServiceKey.Length) karakter)"
if ($DryRun) { Write-Host "MODE    : DRY-RUN (tidak ada data yang ditulis)" -ForegroundColor Yellow }
Write-Host ""

# ---------------------------------------------------------------------------
#  Baca CSV
# ---------------------------------------------------------------------------
if (-not (Test-Path $Csv)) {
    throw "File CSV tidak ditemukan: $Csv"
}

$rows = @(Import-Csv -Path $Csv -Encoding UTF8)
if ($rows.Count -eq 0) { throw "CSV kosong." }

$kolom = $rows[0].PSObject.Properties.Name
foreach ($wajib in @("NIS", "Nama", "Kelas")) {
    if ($kolom -notcontains $wajib) {
        throw "Kolom '$wajib' tidak ada di CSV. Header harus: NIS,Nama,Kelas"
    }
}

Write-Host "Jumlah baris: $($rows.Count)"
Write-Host ""

# ---------------------------------------------------------------------------
#  Ambil daftar kelas (nama -> id)
# ---------------------------------------------------------------------------
$kelasMap = @{}
$kelasUri = "$ProjectUrl/rest/v1/kelas?select=id,nama"

try {
    # Catatan: jangan langsung @(Invoke-Api ...). PowerShell membungkus seluruh
    # array hasil fungsi jadi SATU elemen, sehingga map kelas hanya terisi 1.
    $dataKelas = Invoke-Api -Method Get -Uri $kelasUri
    $kelas = @($dataKelas)

    foreach ($item in $kelas) {
        if ($null -eq $item.nama -or $null -eq $item.id) {
            throw "Format data kelas tidak dikenali: $($item | ConvertTo-Json -Compress -Depth 3)"
        }
        $kelasMap[[string]$item.nama] = $item.id
    }

    if ($kelasMap.Count -eq 0) {
        throw "Tabel kelas kosong. Jalankan cbt\supabase\02_kelas.sql di SQL Editor."
    }

    Write-Host "Kelas terbaca dari database: $($kelasMap.Count)" -ForegroundColor Green
} catch {
    $pesan = $_.Exception.Message

    if ($pesan -match "Forbidden use of secret API key") {
        $saran = "Supabase menolak karena request terdeteksi sebagai browser. Skrip ini sudah mengirim User-Agent non-browser; kalau masih muncul, pakai legacy key service_role."
    } elseif ($pesan -match "PGRST205|42P01|[Cc]ould not find the table") {
        $saran = "Tabel public.kelas belum ada. Jalankan cbt\supabase\02_kelas.sql di SQL Editor."
    } elseif ($pesan -match "HTTP 401|HTTP 403|Invalid API key|JWT") {
        $saran = "ServiceKey ditolak. Pakai secret key (sb_secret_...) atau service_role dari Settings > API Keys."
    } elseif ($pesan -match "gagal koneksi") {
        $saran = "Project URL salah, atau tidak ada koneksi internet."
    } else {
        $saran = ""
    }

    if ($DryRun) {
        Write-Host "PERINGATAN: gagal membaca tabel kelas" -ForegroundColor Yellow
        Write-Host "  $pesan" -ForegroundColor Yellow
        if ($saran) { Write-Host "  -> $saran" -ForegroundColor Yellow }
        Write-Host "  Mode DRY-RUN tetap jalan, tapi validasi kelas dilewati." -ForegroundColor Yellow
    } else {
        Write-Host ""
        Write-Host "Gagal membaca tabel kelas." -ForegroundColor Red
        Write-Host "  $pesan" -ForegroundColor Red
        if ($saran) { Write-Host "  -> $saran" -ForegroundColor Yellow }
        Write-Host ""
        throw "Impor dibatalkan."
    }
}

# ---------------------------------------------------------------------------
#  Proses
# ---------------------------------------------------------------------------
$hasil = New-Object System.Collections.Generic.List[object]
$seenNis = New-Object System.Collections.Generic.HashSet[string]
$sukses = 0
$dilewati = 0
$gagal = 0
$draf = 0
$nomor = 0

foreach ($row in $rows) {
    $nomor++

    $nis = ([string]$row.NIS).Trim()
    $nama = ([string]$row.Nama).Trim()
    $kelas = ([string]$row.Kelas).Trim()
    $email = "$nis@$Domain".ToLower()

    $status = "OK"
    $password = ""

    Write-Progress -Activity "Membuat akun siswa" -Status "$nomor / $($rows.Count) - $nama" `
        -PercentComplete (($nomor / $rows.Count) * 100)

    # --- validasi ---------------------------------------------------------
    if (-not $nis -or -not $nama -or -not $kelas) {
        $status = "GAGAL: data tidak lengkap"
    } elseif ($nis -notmatch '^[A-Za-z0-9._-]+$') {
        $status = "GAGAL: NIS mengandung karakter tidak valid"
    } elseif (-not $seenNis.Add($nis)) {
        $status = "GAGAL: NIS ganda di CSV"
    } elseif ($kelasMap.Count -gt 0 -and -not $kelasMap.ContainsKey($kelas)) {
        $status = "GAGAL: kelas '$kelas' tidak ada di tabel kelas"
    }

    # --- buat akun --------------------------------------------------------
    if ($status -eq "OK") {
        $password = New-Password

        if ($DryRun) {
            $status = "DRY-RUN"
            $draf++
        } else {
            $kelasId = $kelasMap[$kelas]
            $body = @{
                email         = $email
                password      = $password
                email_confirm = $true
                user_metadata = @{
                    nama_lengkap = $nama
                    nomor_induk  = $nis
                    kelas_id     = $kelasId
                }
            } | ConvertTo-Json -Depth 5

            try {
                Invoke-Api -Method Post -Uri "$ProjectUrl/auth/v1/admin/users" -Body $body | Out-Null
                $status = "OK"
                $sukses++
                Write-Host ("  [OK]    {0}  {1}  {2}" -f $nis, $nama, $kelas) -ForegroundColor Green
            } catch {
                $pesan = $_.Exception.Message
                $password = ""

                if ($pesan -match "already been registered|already exists|email address has already") {
                    $status = "SUDAH ADA (dilewati)"
                    $dilewati++
                    Write-Host ("  [SKIP]  {0}  {1}" -f $nis, $nama) -ForegroundColor Yellow
                } else {
                    $status = "GAGAL: $pesan"
                    $gagal++
                    Write-Host ("  [FAIL]  {0}  {1} -> {2}" -f $nis, $nama, $pesan) -ForegroundColor Red
                }
            }

            if ($DelayMs -gt 0) { Start-Sleep -Milliseconds $DelayMs }
        }
    } else {
        $gagal++
        Write-Host ("  [FAIL]  {0}  {1} -> {2}" -f $nis, $nama, $status) -ForegroundColor Red
    }

    $hasil.Add([pscustomobject]@{
        NIS      = $nis
        Nama     = $nama
        Kelas    = $kelas
        Email    = $email
        Password = $password
        Status   = $status
    })
}

Write-Progress -Activity "Membuat akun siswa" -Completed

# ---------------------------------------------------------------------------
#  Simpan hasil
# ---------------------------------------------------------------------------
$keluaran = Join-Path (Split-Path -Parent $MyInvocation.MyCommand.Path) `
    ("akun-siswa-{0}.csv" -f (Get-Date -Format "yyyyMMdd-HHmmss"))

$hasil | Export-Csv -Path $keluaran -NoTypeInformation -Encoding UTF8

Write-Host ""
Write-Host "================= RINGKASAN =================" -ForegroundColor Cyan
if ($DryRun) {
    Write-Host ("Rencana dibuat (dry-run): {0}" -f $draf)
} else {
    Write-Host ("Berhasil dibuat : {0}" -f $sukses)
    Write-Host ("Sudah ada/dilewati: {0}" -f $dilewati)
}
Write-Host ("Gagal           : {0}" -f $gagal)
Write-Host ("File hasil      : {0}" -f $keluaran) -ForegroundColor Cyan
Write-Host ""
if ($DryRun) {
    Write-Host "Ini baru simulasi. Jalankan ulang tanpa -DryRun untuk membuat akun."
} else {
    Write-Host "Bagikan file CSV itu ke siswa (per kelas), atau cetak jadi kartu akun."
    Write-Host "Password hanya muncul di file ini - simpan baik-baik dan jangan diunggah."
}

# CBT11

Aplikasi Computer Based Test berbasis HTML, Tailwind CSS, Vanilla JavaScript,
dan Supabase.

## Struktur

```text
CBT11/
├── cbt/                    Aplikasi CBT
│   ├── index.html          Login siswa/guru
│   ├── app.html            Dashboard
│   ├── guru-soal.html      Bank soal
│   ├── guru-ujian.html     Paket ujian
│   ├── guru-hasil.html     Rekap hasil dan detail jawaban
│   ├── ujian.html          Halaman pengerjaan siswa
│   └── supabase/            File SQL database
├── tools/                  Skrip impor akun siswa
├── serve.ps1               Server lokal
└── .gitignore
```

## Menjalankan

Dari folder `CBT11`:

```powershell
.\serve.ps1 -Port 8030 -Root .\cbt
```

Buka:

```text
http://localhost:8030/index.html
```

File `tools/akun-siswa-*.csv` dan `tools/secret.txt` sengaja tidak masuk Git
karena berisi password siswa atau secret key.

## Database

Jalankan file SQL di Supabase SQL Editor sesuai urutan:

1. `cbt/supabase/schema.sql`
2. `cbt/supabase/02_kelas.sql`
3. `cbt/supabase/03_ujian.sql`
4. `cbt/supabase/04_tipe-soal.sql`
5. `cbt/supabase/05_gambar-soal.sql`
6. `cbt/supabase/06-target-kelas.sql`
7. `cbt/supabase/07-admin.sql`

## Install di Android

CBT11 dapat dipasang sebagai PWA dari Chrome Android. Aplikasi harus dibuka
melalui domain HTTPS (atau `localhost` saat testing). Buka `index.html`, pilih
menu Chrome `...`, lalu pilih **Tambahkan ke layar utama** atau **Install app**.

## Deploy lokal di PC

Panduan lengkap tersedia di [`docs/DEPLOY-PC.md`](docs/DEPLOY-PC.md).

## Import akun siswa tanpa PowerShell

Fitur **Import Siswa** membutuhkan Edge Function agar service key tidak pernah
masuk ke browser. Deploy dengan Supabase CLI dari folder `CBT11`:

```powershell
supabase functions deploy import-siswa
```

Setelah deploy, guru dapat membuka **Dashboard → Import Siswa**, mengunggah
`.xlsx`, `.xls`, atau `.csv` dengan kolom `NIS`, `Nama`, `Kelas`, lalu
mengunduh daftar password hasil import. Password hanya dikirim sebagai hasil
import dan tidak disimpan di database.

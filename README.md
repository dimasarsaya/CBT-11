# Default Project

Dua aplikasi statis yang terpisah, dijalankan dengan satu server lokal.

```
Default Project/
├── kalkulator/             Aplikasi kalkulator
│   ├── index.html
│   ├── script.js
│   └── style.css
│
├── cbt/                    Aplikasi CBT (Supabase)
│   ├── index.html          Login & daftar
│   ├── app.html            Dashboard
│   ├── guru-soal.html      Bank Soal (guru)
│   ├── js/
│   │   ├── config.js       URL + key Supabase
│   │   ├── auth.js
│   │   ├── app.js
│   │   └── soal.js
│   ├── supabase/
│   │   ├── schema.sql
│   │   └── seed.sql
│   └── README.md
│
├── serve.ps1               Server statis untuk keduanya
└── tools/                  Skrip sekali jalan (tidak ikut di-deploy)
    ├── import-siswa.ps1    Buat akun siswa massal via Admin API
    └── contoh-siswa.csv    Template CSV (NIS,Nama,Kelas)

> File `tools/akun-siswa-*.csv` dan `tools/secret.txt` sengaja diabaikan
> Git karena berisi password siswa atau secret key.
```

## Menjalankan

Kalkulator:

```powershell
.\serve.ps1 -Port 8000 -Root .\kalkulator
```

Buka http://localhost:8000/

CBT:

```powershell
.\serve.ps1 -Port 8010 -Root .\cbt
```

Buka http://localhost:8010/

Keduanya bisa jalan bersamaan karena beda port. Tekan `Ctrl+C` di jendela
PowerShell untuk menghentikan server.

## Menghentikan server yang masih jalan

```powershell
Get-NetTCPConnection -LocalPort 8000,8010 -State Listen -ErrorAction SilentlyContinue |
  Select-Object -ExpandProperty OwningProcess -Unique |
  ForEach-Object { Stop-Process -Id $_ -Force }
```

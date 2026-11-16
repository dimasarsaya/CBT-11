# Deploy CBT11 di PC untuk Testing Lokal

Panduan ini menjalankan CBT11 di satu PC agar dapat diakses siswa melalui
Wi-Fi atau LAN yang sama.

## Persyaratan

- Windows 10/11.
- PC dan perangkat siswa berada di jaringan yang sama.
- Folder proyek: `C:\Users\USER\Documents\CBT11`.

Supabase tetap menangani login, database, Storage, dan penilaian. PC hanya
menyajikan file aplikasi CBT.

## Menjalankan server

Buka **PowerShell sebagai Administrator**, lalu jalankan:

```powershell
cd "C:\Users\USER\Documents\CBT11"
powershell -ExecutionPolicy Bypass -File .\serve.ps1 -Port 8030 -Root .\cbt -Network
```

Biarkan jendela PowerShell tetap terbuka. Jika berhasil, muncul:

```text
Serving C:\Users\USER\Documents\CBT11\cbt on all network interfaces at port 8030
```

## Firewall Windows

Jalankan satu kali di PowerShell Administrator:

```powershell
New-NetFirewallRule `
  -DisplayName "CBT11 Testing 8030" `
  -Direction Inbound `
  -Protocol TCP `
  -LocalPort 8030 `
  -Action Allow
```

## Alamat yang dibuka siswa

Buka PowerShell kedua dan jalankan:

```powershell
ipconfig
```

Cari **IPv4 Address** pada adapter Wi-Fi/Ethernet. Contoh:

```text
IPv4 Address : 192.168.1.10
```

Siswa membuka:

```text
http://192.168.1.10:8030/index.html
```

Ganti IP tersebut sesuai hasil `ipconfig`. Siswa tidak boleh memakai
`localhost`, karena `localhost` menunjuk ke perangkat siswa sendiri.

## Edge Function Supabase

Untuk fitur Import Siswa dan Kelola Siswa, deploy fungsi satu kali dari folder
`cbt`:

```powershell
cd "C:\Users\USER\Documents\CBT11\cbt"
npx.cmd supabase functions deploy import-siswa
npx.cmd supabase functions deploy kelola-siswa
```

Service key tidak boleh dimasukkan ke folder `cbt/` atau JavaScript.

## Perkiraan kapasitas testing

| Siswa bersamaan | Keterangan |
|---:|---|
| 10–30 | Disarankan untuk testing awal |
| 50–100 | Uji bertahap, tergantung PC dan Wi-Fi |
| 500–1.600 | Tidak disarankan memakai server lokal |

Untuk 1.600 siswa, deploy frontend ke GitHub Pages, Netlify, atau Vercel agar
dilayani CDN. PC lokal tidak perlu menyala selama ujian.

## Troubleshooting

### `localhost refused to connect`

Server belum berjalan. Jalankan perintah server di atas.

### Siswa tidak dapat membuka alamat IP

Pastikan PC dan siswa berada di jaringan yang sama, gunakan IPv4, izinkan port
8030 di firewall, dan biarkan PowerShell server tetap terbuka.

### Perintah `py` tidak ditemukan

Tidak masalah. CBT11 memakai `serve.ps1`, jadi Python tidak diperlukan.

### Script PowerShell diblokir

Gunakan `-ExecutionPolicy Bypass` seperti pada perintah server.

### Menghentikan server

Tekan `Ctrl + C` pada jendela PowerShell server.

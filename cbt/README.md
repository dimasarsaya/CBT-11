# CBT App

Aplikasi Computer Based Test: HTML + Tailwind CSS (CDN) + Vanilla JS + Supabase (CDN).

## Struktur

```
cbt/
├── index.html          Halaman masuk
├── app.html            Dashboard (setelah login)
├── guru-soal.html      Bank Soal (khusus guru)
├── guru-ujian.html     Paket Ujian (khusus guru)
├── ujian.html          Pengerjaan ujian (murid)
├── js/
│   ├── config.js       URL + key Supabase  <-- hanya file ini yang diubah
│   ├── auth.js         Logika login
│   ├── app.js          Guard sesi + profil + statistik
│   ├── soal.js         CRUD bank soal
│   ├── ujian-guru.js   Buat paket ujian + pilih soal
│   └── ujian.js        Daftar ujian, timer, kirim jawaban
└── supabase/
    ├── schema.sql      Tabel, trigger, RLS, grant
    ├── 02_kelas.sql    Migrasi master kelas (33 kelas)
    ├── 03_ujian.sql    Paket ujian, peserta, penilaian di server
    ├── 04_tipe-soal.sql Tipe soal + poin setiap opsi
    ├── 05_gambar-soal.sql Storage gambar soal
    ├── 06-target-kelas.sql Target kelas per paket
    └── seed.sql        Contoh soal (opsional)
```

> Sudah pernah menjalankan `schema.sql` sebelumnya? Cukup jalankan
> `supabase/02_kelas.sql` untuk menambah tabel `kelas` dan kolom
> `profiles.kelas_id`.

## 1. Siapkan database

Supabase Dashboard → **SQL Editor** → **New query** → tempel isi
`supabase/schema.sql` → **Run**. Ulangi untuk `supabase/seed.sql` bila ingin
contoh soal.

## 2. Isi konfigurasi

Buka `js/config.js`, ubah dua baris:

```js
const SUPABASE_URL = "https://<project-ref>.supabase.co";
const SUPABASE_KEY = "sb_publishable_..."; // atau anon key (eyJ...)
```

Ambil di **Settings → API Keys**. Jangan pernah memakai `sb_secret_...` /
`service_role` di sini.

Selama key belum diisi, halaman menampilkan peringatan kuning dan tombol
dinonaktifkan.

## 3. Jalankan

Dari folder root project:

```powershell
.\serve.ps1 -Port 8010 -Root .\cbt
```

Buka `http://localhost:8010/`.

Jangan buka lewat `file://` — Supabase Auth butuh origin `http(s)`.

## 4. Uji alur

1. Klik **Daftar**, isi nama, NIS, **kelas**, email, password → **Buat akun**.
2. Kalau **Confirm email** aktif, cek kotak masuk lalu klik tautan verifikasi.
   Untuk pengujian cepat, matikan di
   **Authentication → Sign In / Providers → Email → Confirm email**.
3. Masuk → diarahkan ke `app.html`.
4. Trigger `on_auth_user_created` otomatis mengisi tabel `profiles`
   (`nama_lengkap`, `nomor_induk`, `kelas_id`, `role = 'murid'`).

## 5. Master kelas

Jalankan `supabase/02_kelas.sql`. File itu mengisi 33 kelas otomatis:

```sql
insert into public.kelas (nama, urutan, tingkat)
select g::text || '.' || k::text,
       ((g - 7) * 11 + k)::smallint,
       g::smallint
  from generate_series(7, 9) as g
 cross join generate_series(1, 11) as k
on conflict do nothing;
```

Hasilnya `7.1`–`7.11`, `8.1`–`8.11`, `9.1`–`9.11`, dengan kolom `tingkat`
(7/8/9) dan `urutan` (1–33) supaya urutan tampil rapi.

- Tabel `kelas` boleh dibaca `anon` (dibutuhkan form pendaftaran sebelum login).
- Hanya guru yang bisa menambah/mengubah kelas.
- Nama kelas unik tanpa peduli huruf besar/kecil.
- Kelas disimpan di `profiles.kelas_id`, jadi rekap per kelas tinggal `group by`.

Menambah/mengganti kelas di kemudian hari:

```sql
insert into public.kelas (nama, tingkat, urutan)
values ('9.12', 9, 34)
on conflict do nothing;
```

Mengisi kelas untuk akun yang sudah terdaftar:

```sql
update public.profiles p
   set kelas_id = (select id from public.kelas where nama = '8.3')
 where p.nomor_induk = '2210045';
```

## 6. Menjadikan akun sebagai guru

```sql
update public.profiles set role = 'guru' where nomor_induk = '198001012005011001';
```

Logout lalu login ulang. Dashboard guru menampilkan menu Bank Soal (aktif) serta
Hasil Ujian dan Data Murid (masih *Segera*).

## 7. Bank Soal

`guru-soal.html` — hanya bisa dibuka akun dengan `role = 'guru'`; murid yang
mencoba membuka akan dilempar kembali ke dashboard.

- Tambah, edit, dan hapus soal (semua tersimpan langsung ke tabel `bank_soal`)
- Kategori bebas, dengan saran dari kategori yang sudah ada
- Pencarian pertanyaan dan filter kategori
- Kunci jawaban ditandai hijau pada kartu soal
- Validasi klien + proteksi RLS di server (`with check (public.is_guru())`)

## 8. Impor akun siswa massal (1600 akun)

Akun dibuat sekolah dengan username **NIS** dan password acak.

**Persiapan**

1. Jalankan `supabase/02_kelas.sql` (tabel `kelas` wajib sudah ada).
2. Matikan pendaftaran mandiri di
   **Authentication → Sign In / Providers → Allow new users to sign up**.
   Di aplikasi, tombol *Daftar* juga sudah disembunyikan lewat
   `IZINKAN_DAFTAR = false` di `js/config.js`.
3. Siapkan CSV dengan header persis:

   ```csv
   NIS,Nama,Kelas
   2210001,Dimas Pratama,7.1
   2210002,Siti Nurhaliza,7.1
   ```

**Jalankan skrip** (di folder root project):

```powershell
# uji dulu tanpa menulis apa pun
.\tools\import-siswa.ps1 -ProjectUrl "https://<ref>.supabase.co" `
  -ServiceKey "sb_secret_..." -Csv ".\siswa.csv" -DryRun

# kalau hasilnya benar, jalankan sungguhan
.\tools\import-siswa.ps1 -ProjectUrl "https://<ref>.supabase.co" `
  -ServiceKey "sb_secret_..." -Csv ".\siswa.csv"
```

Kalau key sering terpotong saat di-paste, simpan ke file (satu baris, tanpa
tanda kutip) lalu pakai `-KeyFile`:

```powershell
.\tools\import-siswa.ps1 -ProjectUrl "https://<ref>.supabase.co" `
  -KeyFile ".\tools\secret.txt" -Csv ".\siswa.csv" -DryRun
```

Skrip menampilkan sidik jari key (`sb_secret_...w-j5 (41 karakter)`) untuk
memastikan key yang dipakai memang yang aktif. Hapus `secret.txt` setelah impor.

Yang dilakukan skrip:

- email internal `<NIS>@siswa.sekolah.id` (tidak perlu inbox nyata)
- password acak 8 karakter, tanpa huruf/angka ambigu (O, 0, I, 1, l)
- `email_confirm = true` supaya langsung bisa login
- metadata `nama_lengkap`, `nomor_induk`, `kelas_id` → trigger mengisi `profiles`
- aman diulang: akun yang sudah ada dilewati, tidak membuat duplikat
- hasil ditulis ke `tools/akun-siswa-<waktu>.csv` (NIS, Nama, Kelas, Email, Password, Status)

> **Service key hanya untuk skrip ini.** Jangan pernah menaruhnya di folder
> `cbt/`, di `index.html`, atau mengirimkannya ke siapa pun. Skrip berjalan
> di komputer Anda, bukan di browser.

**Jika ada yang gagal**, kolom `Status` menjelaskan sebabnya, misalnya
`GAGAL: kelas '7.12' tidak ada di tabel kelas`.

## 9. Login siswa

- Field **NIS atau email**: angka → dipetakan ke `<NIS>@siswa.sekolah.id`;
  ada `@` → dipakai sebagai email (untuk guru).
- Siswa hanya perlu mengingat NIS + password dari kartu akun.
- Lupa password tidak bisa lewat email (mailbox-nya internal). Reset lewat
  **Authentication → Users**, atau minta skrip reset terpisah.

## 10. Paket ujian & pengerjaan

Jalankan `supabase/03_ujian.sql` sekali di SQL Editor. File ini menambah:

| Tabel | Isi |
| --- | --- |
| `ujian` | Paket ujian: judul, durasi, aktif/nonaktif, acak soal |
| `ujian_soal` | Soal mana saja yang masuk paket + urutannya |
| `peserta_ujian` | Waktu mulai tiap murid (dasar timer di server) |
| `hasil_ujian` (kolom baru) | `ujian_id`, `jumlah_benar`, `jumlah_soal`, `jawaban`, `lewat_waktu` |

Alur guru:

1. **Dashboard → Paket Ujian**.
2. Isi nama, durasi, lalu simpan (biarkan nonaktif dulu).
3. Klik **Atur soal**, centang soal dari bank, **Simpan daftar soal**.
4. Klik **Aktifkan** saat ujian siap.

Alur murid:

1. **Dashboard → Mulai Ujian**.
2. Pilih paket → **Mulai ujian**. Timer berjalan sejak tombol ditekan.
3. Jawab, lalu **Kumpulkan jawaban**. Nilai muncul langsung.

Yang dijaga di sisi server (bukan hanya tampilan):

- `bank_soal` **tidak** bisa dibaca murid lewat REST — soal dikirim lewat
  fungsi `mulai_ujian()` **tanpa** kolom `kunci_jawaban`.
- Nilai dihitung di `kumpulkan_ujian()`; murid tidak bisa mengirim nilai sendiri.
- Nilai tidak dikirim kembali ke browser murid setelah submit. Murid hanya
  melihat konfirmasi bahwa jawaban tersimpan; nilai tersedia di rekap guru.
- Satu murid hanya bisa mengumpulkan sekali per paket (unique index).
- Waktu mulai dicatat di `peserta_ujian`, jadi menutup browser tidak
  menghapus waktu yang sudah berjalan.
- Jawaban sementara juga dicadangkan di `localStorage` perangkat murid.

Untuk jenis soal dan poin, jalankan juga `supabase/04_tipe-soal.sql`.
Guru dapat memilih **Pilihan tunggal**, **Multiple answer**, atau
**Benar/Salah**, lalu mengisi poin A, B, C, dan D. Multiple answer hanya
mendapat poin jika semua pilihan benar dipilih dan tidak ada pilihan salah.

## Catatan

- Penilaian ujian sudah dipindahkan ke RPC `kumpulkan_ujian()`, dan
  `kunci_jawaban` tidak lagi dikirim ke browser murid. Sisa pekerjaan:
  rekap hasil untuk guru (halaman **Hasil Ujian** masih berlabel *Segera*).
- Tailwind via Play CDN cocok untuk prototipe; untuk produksi sebaiknya di-build.
Untuk gambar soal, jalankan `supabase/05_gambar-soal.sql`. Setelah itu guru
dapat mengunggah satu gambar JPG, PNG, atau WebP (maksimal 5 MB) pada setiap
soal. Gambar akan tampil di bank soal dan halaman pengerjaan murid.

Untuk membatasi paket ke kelas tertentu, jalankan `supabase/06-target-kelas.sql`.
Di form paket ujian, pilih satu atau beberapa kelas. Paket tanpa target kelas
berlaku untuk semua kelas.

Multiple answer menggunakan **partial scoring**: setiap pilihan benar yang
dipilih mendapat poinnya. Pilihan salah tidak mendapat poin, tetapi tidak
menghapus poin dari pilihan benar.

Editor soal menggunakan Quill dan mendukung teks tebal, miring, garis bawah,
serta daftar bernomor/bullet pada pertanyaan dan pilihan jawaban.

Untuk autosave jawaban, jalankan `supabase/08-autosave-jawaban.sql` setelah
migrasi target kelas. Jawaban disimpan lokal dan disinkronkan ke server saat
koneksi tersedia kembali.

Untuk menjaga detail riwayat saat bank soal diedit, jalankan
`supabase/10-snapshot-hasil.sql`. Snapshot berlaku untuk hasil ujian baru.

Untuk monitoring siswa aktif, jalankan `supabase/11-monitoring-ujian.sql`.

Untuk akun guru dan penugasan kelas, jalankan `supabase/12-guru-kelas.sql`.

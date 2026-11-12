-- ============================================================================
--  CONTOH DATA AWAL (opsional)
--  Jalankan SETELAH schema.sql, di SQL Editor yang sama.
-- ============================================================================

-- Hapus dulu contoh lama supaya tidak dobel saat dijalankan berulang.
delete from public.bank_soal
 where kategori in ('Bahasa Indonesia', 'Story Telling');

insert into public.bank_soal
  (pertanyaan, opsi_a, opsi_b, opsi_c, opsi_d, kunci_jawaban, kategori)
values
  ('Ide pokok adalah ...',
   'kalimat utama dalam paragraf',
   'kalimat penjelas di akhir paragraf',
   'kata hubung antarkalimat',
   'judul bacaan',
   'A',
   'Bahasa Indonesia'),

  ('Kalimat yang menggunakan ejaan sesuai PUEBI adalah ...',
   'Ia membeli buku, pensil dan penghapus.',
   'Ia membeli buku, pensil, dan penghapus.',
   'ia membeli Buku, pensil, dan penghapus.',
   'Ia membeli buku pensil dan penghapus.',
   'B',
   'Bahasa Indonesia'),

  ('Sinonim kata "cerdas" adalah ...',
   'lambat',
   'rajin',
   'pandai',
   'kuat',
   'C',
   'Bahasa Indonesia'),

  ('The generic structure of a narrative text is ...',
   'Orientation - Complication - Resolution',
   'Goal - Materials - Steps',
   'Thesis - Arguments - Reiteration',
   'Identification - Description',
   'A',
   'Story Telling'),

  ('Once upon a time, there was a poor farmer. The underlined phrase belongs to ...',
   'Complication',
   'Orientation',
   'Resolution',
   'Coda',
   'B',
   'Story Telling'),

  ('The moral value of "The Tortoise and the Hare" is ...',
   'Never trust a stranger.',
   'Slow and steady wins the race.',
   'Always help your friends.',
   'Money cannot buy happiness.',
   'B',
   'Story Telling');

-- ----------------------------------------------------------------------------
--  Jadikan akun guru (ganti nomor_induk sesuai data guru Anda)
-- ----------------------------------------------------------------------------
-- update public.profiles set role = 'guru' where nomor_induk = '198001012005011001';

-- ----------------------------------------------------------------------------
--  Cek hasil
-- ----------------------------------------------------------------------------
select kategori, count(*) as jumlah_soal
  from public.bank_soal
 group by kategori
 order by kategori;

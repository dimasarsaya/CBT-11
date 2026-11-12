-- ============================================================================
--  GAMBAR PADA SOAL
--  Jalankan setelah 03_ujian.sql dan 04_tipe-soal.sql.
-- ============================================================================

alter table public.bank_soal add column if not exists gambar_url  text;
alter table public.bank_soal add column if not exists gambar_path text;

-- Bucket publik karena gambar soal bukan data rahasia. Kunci jawaban tetap
-- tidak disimpan di URL dan tetap dilindungi oleh RLS tabel bank_soal.
insert into storage.buckets (id, name, public)
values ('soal-images', 'soal-images', true)
on conflict (id) do update set public = true;

drop policy if exists "soal-images: baca publik" on storage.objects;
create policy "soal-images: baca publik"
  on storage.objects for select
  to public
  using (bucket_id = 'soal-images');

drop policy if exists "soal-images: upload guru" on storage.objects;
create policy "soal-images: upload guru"
  on storage.objects for insert
  to authenticated
  with check (bucket_id = 'soal-images' and public.is_guru());

drop policy if exists "soal-images: ubah guru" on storage.objects;
create policy "soal-images: ubah guru"
  on storage.objects for update
  to authenticated
  using (bucket_id = 'soal-images' and public.is_guru())
  with check (bucket_id = 'soal-images' and public.is_guru());

drop policy if exists "soal-images: hapus guru" on storage.objects;
create policy "soal-images: hapus guru"
  on storage.objects for delete
  to authenticated
  using (bucket_id = 'soal-images' and public.is_guru());

-- Kirim URL gambar tanpa mengirim kunci jawaban ke murid.
create or replace function public.mulai_ujian(p_ujian_id bigint)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_ujian public.ujian;
  v_peserta public.peserta_ujian;
  v_batas timestamptz;
  v_soal jsonb;
begin
  if v_uid is null then raise exception 'Anda harus login untuk memulai ujian.'; end if;
  select * into v_ujian from public.ujian where id = p_ujian_id;
  if not found then raise exception 'Paket ujian tidak ditemukan.'; end if;
  if not v_ujian.aktif then raise exception 'Ujian ini sedang ditutup oleh guru.'; end if;
  if exists (select 1 from public.hasil_ujian where ujian_id = p_ujian_id and id_murid = v_uid) then
    raise exception 'Anda sudah mengumpulkan ujian ini.';
  end if;

  select * into v_peserta from public.peserta_ujian where ujian_id = p_ujian_id and murid_id = v_uid;
  if not found then
    insert into public.peserta_ujian (ujian_id, murid_id) values (p_ujian_id, v_uid) returning * into v_peserta;
  end if;
  v_batas := v_peserta.mulai_at + make_interval(mins => v_ujian.durasi_menit);

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', b.id, 'pertanyaan', b.pertanyaan,
    'opsi_a', b.opsi_a, 'opsi_b', b.opsi_b, 'opsi_c', b.opsi_c, 'opsi_d', b.opsi_d,
    'kategori', b.kategori, 'tipe_soal', b.tipe_soal, 'gambar_url', b.gambar_url
  ) order by case when v_ujian.acak_soal then md5(v_uid::text || us.soal_id::text) else lpad(us.urutan::text, 6, '0') end), '[]'::jsonb)
  into v_soal
  from public.ujian_soal us join public.bank_soal b on b.id = us.soal_id
  where us.ujian_id = p_ujian_id;

  if jsonb_array_length(v_soal) = 0 then raise exception 'Paket ujian ini belum berisi soal. Hubungi guru Anda.'; end if;
  return jsonb_build_object(
    'ujian', jsonb_build_object('id', v_ujian.id, 'judul', v_ujian.judul, 'deskripsi', v_ujian.deskripsi, 'durasi_menit', v_ujian.durasi_menit),
    'mulai_at', v_peserta.mulai_at, 'batas', v_batas, 'soal', v_soal
  );
end;
$$;

grant execute on function public.mulai_ujian(bigint) to authenticated;

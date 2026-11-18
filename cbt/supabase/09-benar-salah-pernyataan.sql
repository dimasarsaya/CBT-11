-- ============================================================================
--  BENAR/SALAH DENGAN BANYAK PERNYATAAN
--  Jalankan setelah 08-autosave-jawaban.sql.
-- ============================================================================

alter table public.bank_soal add column if not exists pernyataan jsonb not null default '[]'::jsonb;

-- Mengirim daftar pernyataan ke murid tanpa membuka kunci jawaban.
create or replace function public.ambil_pernyataan_ujian(p_ujian_id bigint)
returns table (soal_id bigint, pernyataan jsonb)
language sql stable security definer set search_path = public
as $$
  select b.id, b.pernyataan
  from public.ujian_soal us
  join public.bank_soal b on b.id = us.soal_id
  where us.ujian_id = p_ujian_id
    and exists (select 1 from public.peserta_ujian p where p.ujian_id = p_ujian_id and p.murid_id = auth.uid());
$$;

-- Penilaian mendukung jawaban benar/salah berbentuk object:
-- {"nomor_soal":{"0":"A","1":"B"}}
create or replace function public.kumpulkan_ujian(p_ujian_id bigint, p_jawaban jsonb)
returns jsonb language plpgsql security definer set search_path = public
as $$
declare
  v_uid uuid := auth.uid(); v_ujian public.ujian; v_peserta public.peserta_ujian;
  v_total integer; v_benar integer; v_skor integer; v_poin numeric(10,2); v_maksimal numeric(10,2);
  v_batas timestamptz; v_lewat boolean := false; v_jawaban jsonb := coalesce(p_jawaban, '{}'::jsonb);
begin
  if v_uid is null then raise exception 'Anda harus login untuk mengumpulkan ujian.'; end if;
  select * into v_ujian from public.ujian where id = p_ujian_id;
  if not found then raise exception 'Paket ujian tidak ditemukan.'; end if;
  if exists (select 1 from public.hasil_ujian where ujian_id = p_ujian_id and id_murid = v_uid) then raise exception 'Jawaban Anda sudah tersimpan sebelumnya.'; end if;

  with soal as (
    select b.*, v_jawaban -> (b.id::text) as jawab_json,
      regexp_replace(upper(trim(coalesce(v_jawaban ->> (b.id::text), ''))), '\s+', '', 'g') as jawab
    from public.ujian_soal us join public.bank_soal b on b.id = us.soal_id where us.ujian_id = p_ujian_id
  )
  select count(*)::integer,
    coalesce(sum(case
      when tipe_soal = 'benar_salah' then (select count(*) from jsonb_array_elements(pernyataan) with ordinality s(value, n) where upper(coalesce(jawab_json ->> ((s.n - 1)::text), '')) = upper(s.value ->> 'kunci'))
      when jawab = regexp_replace(upper(kunci_jawaban), '\s+', '', 'g') then 1 else 0 end), 0)::integer,
    coalesce(sum(case
      when tipe_soal = 'benar_salah' then (select coalesce(sum(coalesce((s.value ->> 'poin')::numeric, poin_a)),0) from jsonb_array_elements(pernyataan) with ordinality s(value, n) where upper(coalesce(jawab_json ->> ((s.n - 1)::text), '')) = upper(s.value ->> 'kunci'))
      when tipe_soal = 'multiple' then
        case when position('A' in ',' || jawab || ',') > 0 and position('A' in kunci_jawaban) > 0 then poin_a else 0 end + case when position('B' in ',' || jawab || ',') > 0 and position('B' in kunci_jawaban) > 0 then poin_b else 0 end + case when position('C' in ',' || jawab || ',') > 0 and position('C' in kunci_jawaban) > 0 then poin_c else 0 end + case when position('D' in ',' || jawab || ',') > 0 and position('D' in kunci_jawaban) > 0 then poin_d else 0 end
      when jawab = regexp_replace(upper(kunci_jawaban), '\s+', '', 'g') then case when jawab = 'A' then poin_a when jawab = 'B' then poin_b when jawab = 'C' then poin_c when jawab = 'D' then poin_d else 0 end else 0 end), 0),
    coalesce(sum(case
      when tipe_soal = 'benar_salah' then (select coalesce(sum(coalesce((s.value ->> 'poin')::numeric, poin_a)),0) from jsonb_array_elements(pernyataan) s(value))
      when tipe_soal = 'multiple' then case when position('A' in kunci_jawaban) > 0 then poin_a else 0 end + case when position('B' in kunci_jawaban) > 0 then poin_b else 0 end + case when position('C' in kunci_jawaban) > 0 then poin_c else 0 end + case when position('D' in kunci_jawaban) > 0 then poin_d else 0 end
      else case when kunci_jawaban = 'A' then poin_a when kunci_jawaban = 'B' then poin_b when kunci_jawaban = 'C' then poin_c when kunci_jawaban = 'D' then poin_d else 0 end end), 0)
  into v_total, v_benar, v_poin, v_maksimal from soal;

  if v_total = 0 or v_maksimal <= 0 then raise exception 'Paket ujian ini belum memiliki poin yang valid.'; end if;
  v_skor := round(v_poin / v_maksimal * 100)::integer;
  select * into v_peserta from public.peserta_ujian where ujian_id = p_ujian_id and murid_id = v_uid;
  if found then v_batas := v_peserta.mulai_at + make_interval(mins => v_ujian.durasi_menit); v_lewat := now() > v_batas + interval '2 minutes'; else insert into public.peserta_ujian (ujian_id,murid_id) values (p_ujian_id,v_uid); end if;
  insert into public.hasil_ujian (id_murid,ujian_id,kategori,total_skor,jumlah_benar,jumlah_soal,jawaban,lewat_waktu,poin_diperoleh,poin_maksimal) values (v_uid,p_ujian_id,v_ujian.judul,v_skor,v_benar,v_total,v_jawaban,v_lewat,v_poin,v_maksimal);
  update public.peserta_ujian set selesai_at = now() where ujian_id = p_ujian_id and murid_id = v_uid;
  return jsonb_build_object('terkirim',true,'lewat_waktu',v_lewat);
end;
$$;

grant execute on function public.ambil_pernyataan_ujian(bigint) to authenticated;
grant execute on function public.kumpulkan_ujian(bigint,jsonb) to authenticated;

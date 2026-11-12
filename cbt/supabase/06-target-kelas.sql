-- ============================================================================
--  TARGET KELAS PADA PAKET UJIAN
--  Jalankan setelah 03_ujian.sql.
-- ============================================================================

create table if not exists public.ujian_kelas (
  ujian_id bigint not null references public.ujian (id) on delete cascade,
  kelas_id smallint not null references public.kelas (id) on delete cascade,
  primary key (ujian_id, kelas_id)
);

create index if not exists ujian_kelas_kelas_idx on public.ujian_kelas (kelas_id);

alter table public.ujian_kelas enable row level security;

drop policy if exists "ujian_kelas: kelola oleh guru" on public.ujian_kelas;
create policy "ujian_kelas: kelola oleh guru"
  on public.ujian_kelas for all
  to authenticated
  using (public.is_guru())
  with check (public.is_guru());

grant select, insert, update, delete on public.ujian_kelas to authenticated;

-- Paket tanpa baris target kelas = berlaku untuk semua kelas (kompatibel dengan
-- paket lama). Paket dengan baris target hanya terlihat kelas yang dipilih.
drop function if exists public.daftar_ujian();
create or replace function public.daftar_ujian()
returns table (
  id bigint, judul text, deskripsi text, durasi_menit integer,
  jumlah_soal bigint, sudah_selesai boolean
)
language sql stable security definer set search_path = public
as $$
  select u.id, u.judul, u.deskripsi, u.durasi_menit,
    (select count(*) from public.ujian_soal us where us.ujian_id = u.id),
    exists (select 1 from public.hasil_ujian h where h.ujian_id = u.id and h.id_murid = auth.uid())
  from public.ujian u
  left join public.profiles p on p.id = auth.uid()
  where u.aktif
    and (not exists (select 1 from public.ujian_kelas uk where uk.ujian_id = u.id)
      or exists (select 1 from public.ujian_kelas uk where uk.ujian_id = u.id and uk.kelas_id = p.kelas_id))
  order by u.created_at desc;
$$;

-- Ganti fungsi mulai agar murid tidak dapat membuka paket dengan URL/RPC
-- langsung jika kelasnya tidak termasuk target.
create or replace function public.mulai_ujian(p_ujian_id bigint)
returns jsonb language plpgsql security definer set search_path = public
as $$
declare
  v_uid uuid := auth.uid(); v_ujian public.ujian; v_peserta public.peserta_ujian;
  v_batas timestamptz; v_soal jsonb;
begin
  if v_uid is null then raise exception 'Anda harus login untuk memulai ujian.'; end if;
  select * into v_ujian from public.ujian where id = p_ujian_id;
  if not found then raise exception 'Paket ujian tidak ditemukan.'; end if;
  if not v_ujian.aktif then raise exception 'Ujian ini sedang ditutup oleh guru.'; end if;
  if exists (select 1 from public.hasil_ujian where ujian_id = p_ujian_id and id_murid = v_uid) then raise exception 'Anda sudah mengumpulkan ujian ini.'; end if;
  if exists (select 1 from public.ujian_kelas where ujian_id = p_ujian_id)
     and not exists (select 1 from public.ujian_kelas uk join public.profiles p on p.kelas_id = uk.kelas_id where uk.ujian_id = p_ujian_id and p.id = v_uid) then
    raise exception 'Ujian ini tidak ditujukan untuk kelas Anda.';
  end if;
  select * into v_peserta from public.peserta_ujian where ujian_id = p_ujian_id and murid_id = v_uid;
  if not found then insert into public.peserta_ujian (ujian_id, murid_id) values (p_ujian_id, v_uid) returning * into v_peserta; end if;
  v_batas := v_peserta.mulai_at + make_interval(mins => v_ujian.durasi_menit);
  select coalesce(jsonb_agg(jsonb_build_object('id',b.id,'pertanyaan',b.pertanyaan,'opsi_a',b.opsi_a,'opsi_b',b.opsi_b,'opsi_c',b.opsi_c,'opsi_d',b.opsi_d,'kategori',b.kategori,'tipe_soal',b.tipe_soal,'gambar_url',b.gambar_url) order by case when v_ujian.acak_soal then md5(v_uid::text || us.soal_id::text) else lpad(us.urutan::text,6,'0') end),'[]'::jsonb) into v_soal
  from public.ujian_soal us join public.bank_soal b on b.id = us.soal_id where us.ujian_id = p_ujian_id;
  if jsonb_array_length(v_soal)=0 then raise exception 'Paket ujian ini belum berisi soal. Hubungi guru Anda.'; end if;
  return jsonb_build_object('ujian',jsonb_build_object('id',v_ujian.id,'judul',v_ujian.judul,'deskripsi',v_ujian.deskripsi,'durasi_menit',v_ujian.durasi_menit),'mulai_at',v_peserta.mulai_at,'batas',v_batas,'soal',v_soal);
end;
$$;

grant execute on function public.daftar_ujian() to authenticated;
grant execute on function public.mulai_ujian(bigint) to authenticated;

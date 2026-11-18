-- ============================================================================
--  SNAPSHOT SOAL PADA HASIL UJIAN
--  Agar edit bank soal tidak mengubah detail riwayat lama.
-- ============================================================================

alter table public.hasil_ujian add column if not exists soal_snapshot jsonb;

create or replace function public.simpan_snapshot_hasil()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.soal_snapshot is null and new.ujian_id is not null then
    select coalesce(jsonb_agg(jsonb_build_object(
      'id', b.id, 'pertanyaan', b.pertanyaan,
      'opsi_a', b.opsi_a, 'opsi_b', b.opsi_b, 'opsi_c', b.opsi_c, 'opsi_d', b.opsi_d,
      'kunci_jawaban', b.kunci_jawaban, 'tipe_soal', b.tipe_soal,
      'poin_a', b.poin_a, 'poin_b', b.poin_b, 'poin_c', b.poin_c, 'poin_d', b.poin_d,
      'pernyataan', b.pernyataan
    ) order by us.urutan), '[]'::jsonb)
    into new.soal_snapshot
    from public.ujian_soal us
    join public.bank_soal b on b.id = us.soal_id
    where us.ujian_id = new.ujian_id;
  end if;
  return new;
end;
$$;

drop trigger if exists hasil_ujian_snapshot_before_insert on public.hasil_ujian;
create trigger hasil_ujian_snapshot_before_insert
before insert on public.hasil_ujian
for each row execute function public.simpan_snapshot_hasil();

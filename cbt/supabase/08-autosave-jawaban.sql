-- ============================================================================
--  AUTOSAVE JAWABAN MURID
--  Jalankan setelah 06-target-kelas.sql.
-- ============================================================================

alter table public.peserta_ujian add column if not exists draft_jawaban jsonb not null default '{}'::jsonb;
alter table public.peserta_ujian add column if not exists draft_updated_at timestamptz;

create or replace function public.simpan_draft_jawaban(
  p_ujian_id bigint,
  p_jawaban jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'Anda harus login.'; end if;
  update public.peserta_ujian
     set draft_jawaban = coalesce(p_jawaban, '{}'::jsonb), draft_updated_at = now()
   where ujian_id = p_ujian_id and murid_id = v_uid and selesai_at is null;
  if not found then raise exception 'Sesi ujian tidak ditemukan atau sudah selesai.'; end if;
  return jsonb_build_object('tersimpan', true, 'waktu', now());
end;
$$;

create or replace function public.ambil_draft_jawaban(p_ujian_id bigint)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
  select coalesce(draft_jawaban, '{}'::jsonb)
  from public.peserta_ujian
  where ujian_id = p_ujian_id and murid_id = auth.uid();
$$;

grant execute on function public.simpan_draft_jawaban(bigint, jsonb) to authenticated;
grant execute on function public.ambil_draft_jawaban(bigint) to authenticated;

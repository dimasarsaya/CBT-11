-- ============================================================================
--  MONITORING SISWA YANG SEDANG MENGERJAKAN
-- ============================================================================

alter table public.peserta_ujian add column if not exists terakhir_terlihat_at timestamptz;

create or replace function public.heartbeat_ujian(p_ujian_id bigint)
returns jsonb language plpgsql security definer set search_path = public
as $$
begin
  update public.peserta_ujian
     set terakhir_terlihat_at = now()
   where ujian_id = p_ujian_id and murid_id = auth.uid() and selesai_at is null;
  return jsonb_build_object('ok', true, 'waktu', now());
end;
$$;

grant execute on function public.heartbeat_ujian(bigint) to authenticated;

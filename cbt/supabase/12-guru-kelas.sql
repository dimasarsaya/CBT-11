-- ============================================================================
--  PENUGASAN GURU KE KELAS
-- ============================================================================

create table if not exists public.guru_kelas (
  guru_id uuid not null references public.profiles (id) on delete cascade,
  kelas_id smallint not null references public.kelas (id) on delete cascade,
  primary key (guru_id, kelas_id)
);

alter table public.guru_kelas enable row level security;

drop policy if exists "guru_kelas: admin kelola" on public.guru_kelas;
create policy "guru_kelas: admin kelola" on public.guru_kelas for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

drop policy if exists "guru_kelas: guru baca sendiri" on public.guru_kelas;
create policy "guru_kelas: guru baca sendiri" on public.guru_kelas for select to authenticated
  using (guru_id = auth.uid() or public.is_admin());

grant select, insert, update, delete on public.guru_kelas to authenticated;

-- Guru hanya dapat membaca hasil siswa dari kelas yang ditugaskan.
drop policy if exists "hasil_ujian: baca oleh guru" on public.hasil_ujian;
drop policy if exists "hasil_ujian: guru sesuai kelas" on public.hasil_ujian;
create policy "hasil_ujian: guru sesuai kelas" on public.hasil_ujian for select to authenticated
  using (
    public.is_admin()
    or exists (
      select 1 from public.profiles murid
      join public.guru_kelas gk on gk.kelas_id = murid.kelas_id
      where murid.id = hasil_ujian.id_murid and gk.guru_id = auth.uid()
    )
  );

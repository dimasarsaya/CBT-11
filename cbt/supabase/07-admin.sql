-- ============================================================================
--  ROLE ADMINISTRATOR
--  Jalankan setelah schema.sql dan migrasi sebelumnya.
-- ============================================================================

alter table public.profiles
  drop constraint if exists profiles_role_check;

alter table public.profiles
  add constraint profiles_role_check
  check (role in ('admin', 'guru', 'murid'));

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role = 'admin'
  );
$$;

grant execute on function public.is_admin() to authenticated;

-- Admin boleh menggunakan area baca/kelola guru bila diperlukan untuk
-- administrasi dan statistik dashboard.
create or replace function public.is_guru()
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role in ('guru', 'admin')
  );
$$;

grant execute on function public.is_guru() to anon, authenticated;

-- Promosikan akun administrator yang sudah dibuat di Authentication.
update public.profiles p
set role = 'admin', updated_at = now()
from auth.users u
where p.id = u.id
  and lower(u.email) = lower('sebelas@smpn11-depok.sch.id');

select p.id, u.email, p.nama_lengkap, p.role
from public.profiles p
join auth.users u on u.id = p.id
where lower(u.email) = lower('sebelas@smpn11-depok.sch.id');

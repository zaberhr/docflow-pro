create table public.profiles (
  id uuid primary key references auth.users on delete cascade,
  full_name text not null default '',
  email text not null,
  role text not null default 'user' check (role in ('admin','user')),
  account_status text not null default 'active' check (account_status in ('active','inactive')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table public.documents (
  id uuid primary key default gen_random_uuid(),
  original_filename text not null,
  display_name text not null,
  storage_path text not null unique,
  file_size bigint not null check (file_size > 0),
  version int not null default 1 check (version > 0),
  status text not null default 'active' check (status in ('active','archived')),
  uploaded_by uuid references public.profiles on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table public.document_permissions (
  id uuid primary key default gen_random_uuid(),
  document_id uuid not null references public.documents on delete cascade,
  user_id uuid not null references public.profiles on delete cascade,
  can_edit boolean not null default false,
  granted_by uuid references public.profiles on delete set null,
  granted_at timestamptz not null default now(),
  unique (document_id, user_id)
);
create table public.editing_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles on delete cascade,
  document_id uuid not null references public.documents on delete cascade,
  session_data jsonb not null default '{}',
  revision int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, document_id)
);
create table public.document_versions (
  id uuid primary key default gen_random_uuid(),
  document_id uuid not null references public.documents on delete cascade,
  user_id uuid not null references public.profiles on delete cascade,
  version_number int not null,
  storage_path text not null unique,
  created_at timestamptz not null default now(),
  unique (document_id, user_id, version_number)
);
create table public.activity_logs (
  id bigint generated always as identity primary key,
  user_id uuid references public.profiles on delete set null,
  document_id uuid references public.documents on delete set null,
  action text not null,
  details jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create index on public.document_permissions (user_id);
create index on public.activity_logs (created_at desc);

create function public.is_active() returns boolean language sql stable security definer set search_path = '' as
$$ select exists(select 1 from public.profiles where id = auth.uid() and account_status = 'active') $$;
create function public.is_admin() returns boolean language sql stable security definer set search_path = '' as
$$ select exists(select 1 from public.profiles where id = auth.uid() and role = 'admin' and account_status = 'active') $$;
create function public.can_access(doc uuid, editing boolean default false) returns boolean language sql stable security definer set search_path = '' as
$$ select public.is_admin() or (public.is_active() and exists(
  select 1 from public.document_permissions p join public.documents d on d.id = p.document_id
  where p.document_id = doc and p.user_id = auth.uid() and d.status = 'active' and (p.can_edit or not editing))) $$;

-- Role is never read from sign-up data.
create function public.handle_new_user() returns trigger language plpgsql security definer set search_path = '' as
$$ begin
  insert into public.profiles (id, email, full_name) values (new.id, new.email, coalesce(new.raw_user_meta_data->>'full_name',''));
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();

create function public.touch() returns trigger language plpgsql as
$$ begin new.updated_at = now(); return new; end $$;
create trigger touch before update on public.profiles for each row execute function public.touch();
create trigger touch before update on public.documents for each row execute function public.touch();
create trigger touch before update on public.editing_sessions for each row execute function public.touch();

alter table public.profiles enable row level security;
alter table public.documents enable row level security;
alter table public.document_permissions enable row level security;
alter table public.editing_sessions enable row level security;
alter table public.document_versions enable row level security;
alter table public.activity_logs enable row level security;

revoke all on public.profiles, public.documents, public.document_permissions, public.editing_sessions, public.document_versions, public.activity_logs from anon, authenticated;
grant select on public.profiles, public.activity_logs to authenticated;
grant update (full_name) on public.profiles to authenticated;
grant select, insert, update, delete on public.documents, public.document_permissions, public.editing_sessions to authenticated;
grant select, insert on public.document_versions to authenticated;

create policy read on public.profiles for select to authenticated using (id = auth.uid() or public.is_admin());
create policy rename_self on public.profiles for update to authenticated using (id = auth.uid() and public.is_active()) with check (id = auth.uid());
create policy read on public.documents for select to authenticated using (public.can_access(id));
create policy admin on public.documents for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy read on public.document_permissions for select to authenticated using (user_id = auth.uid() and public.is_active());
create policy admin on public.document_permissions for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy own on public.editing_sessions for all to authenticated
  using (user_id = auth.uid() and public.can_access(document_id, true))
  with check (user_id = auth.uid() and public.can_access(document_id, true));
create policy read on public.document_versions for select to authenticated using (user_id = auth.uid() and public.can_access(document_id));
create policy add on public.document_versions for insert to authenticated with check (user_id = auth.uid() and public.can_access(document_id, true));
create policy read on public.activity_logs for select to authenticated using (public.is_admin());

-- Private buckets. Originals: admin writes only, never overwritten.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('originals','originals',false,52428800,'{application/pdf}'),
  ('edited','edited',false,52428800,'{application/pdf}');
create policy originals_read on storage.objects for select to authenticated using (
  bucket_id = 'originals' and (public.is_admin() or exists(select 1 from public.documents d where d.storage_path = name and public.can_access(d.id))));
create policy originals_add on storage.objects for insert to authenticated with check (bucket_id = 'originals' and public.is_admin());
create policy originals_delete on storage.objects for delete to authenticated using (bucket_id = 'originals' and public.is_admin());
-- Edited path: <user_id>/<document_id>/<file>.pdf
create policy edited_read on storage.objects for select to authenticated using (
  bucket_id = 'edited' and public.is_active() and (storage.foldername(name))[1] = auth.uid()::text);
create policy edited_add on storage.objects for insert to authenticated with check (
  bucket_id = 'edited' and (storage.foldername(name))[1] = auth.uid()::text
  and exists(select 1 from public.documents d where d.id::text = (storage.foldername(name))[2] and public.can_access(d.id, true)));

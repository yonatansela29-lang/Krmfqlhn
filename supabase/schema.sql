-- Run this once in Supabase Dashboard > SQL Editor.
create extension if not exists pgcrypto;

create table if not exists public.reviews (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  author_name text not null check (char_length(author_name) between 1 and 120),
  author_email text,
  title text not null check (char_length(title) between 1 and 120),
  rating smallint not null check (rating between 1 and 5),
  comment text not null check (char_length(comment) between 1 and 2000),
  created_at timestamptz not null default now()
);

create table if not exists public.uploads (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  author_name text not null check (char_length(author_name) between 1 and 120),
  author_email text,
  caption text not null check (char_length(caption) between 1 and 500),
  file_name text not null check (char_length(file_name) between 1 and 255),
  mime_type text not null check (char_length(mime_type) between 1 and 120),
  storage_path text not null unique,
  created_at timestamptz not null default now()
);

create index if not exists reviews_created_at_idx on public.reviews (created_at desc);
create index if not exists uploads_created_at_idx on public.uploads (created_at desc);

alter table public.reviews enable row level security;
alter table public.uploads enable row level security;

drop policy if exists "Signed-in members can read reviews" on public.reviews;
create policy "Signed-in members can read reviews"
  on public.reviews for select to authenticated using (true);

drop policy if exists "Members can create attributed reviews" on public.reviews;
create policy "Members can create attributed reviews"
  on public.reviews for insert to authenticated
  with check (
    user_id = auth.uid()
    and author_email is not distinct from (auth.jwt() ->> 'email')
    and author_name = coalesce(
      auth.jwt() -> 'user_metadata' ->> 'full_name',
      auth.jwt() -> 'user_metadata' ->> 'name',
      auth.jwt() ->> 'email'
    )
  );

drop policy if exists "Signed-in members can read upload details" on public.uploads;
create policy "Signed-in members can read upload details"
  on public.uploads for select to authenticated using (true);

drop policy if exists "Members can create attributed uploads" on public.uploads;
create policy "Members can create attributed uploads"
  on public.uploads for insert to authenticated
  with check (
    user_id = auth.uid()
    and author_email is not distinct from (auth.jwt() ->> 'email')
    and author_name = coalesce(
      auth.jwt() -> 'user_metadata' ->> 'full_name',
      auth.jwt() -> 'user_metadata' ->> 'name',
      auth.jwt() ->> 'email'
    )
  );

-- A public bucket lets the community view art without expiring signed links.
-- Only authenticated owners can add files, and each user gets their own folder.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'panelverse-art',
  'panelverse-art',
  true,
  26214400,
  array['image/jpeg','image/png','image/gif','image/webp','image/avif','application/pdf']
)
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Signed-in members can upload art" on storage.objects;
create policy "Signed-in members can upload art"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'panelverse-art'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "Owners can remove their own art" on storage.objects;
create policy "Owners can remove their own art"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'panelverse-art'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

grant select, insert on public.reviews to authenticated;
grant select, insert on public.uploads to authenticated;

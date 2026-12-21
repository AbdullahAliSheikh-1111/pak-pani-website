-- PakPani: Gift Aid declarations. Supabase > SQL Editor mein paste karke Run karein.
-- setup.sql pehle chal chuki honi chahiye (is_admin() usi mein hai).
create table if not exists public.gift_aid (
    id               uuid primary key default gen_random_uuid(),
    created_at       timestamptz not null default now(),
    full_name        text not null check (char_length(full_name) between 1 and 100),
    home_address     text not null check (char_length(home_address) between 1 and 300),
    postcode         text not null check (char_length(postcode) between 1 and 12),
    declaration_date date not null,
    declaration      text not null check (char_length(declaration) <= 600),
    agreed           boolean not null check (agreed)
);
alter table public.gift_aid enable row level security;
drop policy if exists "gift_aid: anyone can send" on public.gift_aid;
drop policy if exists "gift_aid: admins can read" on public.gift_aid;
create policy "gift_aid: anyone can send" on public.gift_aid
    for insert to anon, authenticated with check (true);
create policy "gift_aid: admins can read" on public.gift_aid
    for select to authenticated using (public.is_admin());
revoke all on public.gift_aid from anon, authenticated;
grant insert (full_name, home_address, postcode, declaration_date, declaration, agreed)
    on public.gift_aid to anon, authenticated;
grant select on public.gift_aid to authenticated;

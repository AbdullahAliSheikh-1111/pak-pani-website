-- =====================================================================
-- PakPani: database setup
-- Supabase > SQL Editor > New query > is poori file ko paste karke Run karein.
-- Ye script dobara chalana bhi safe hai (pehle se bani cheezein nahi tootengi).
-- =====================================================================


-- ---------------------------------------------------------------------
-- 1. ADMINS: sirf in emails wale log admin page ka data dekh sakte hain
-- ---------------------------------------------------------------------
create table if not exists public.admins (
    email      text primary key,
    created_at timestamptz not null default now()
);

-- Admin emails (naya admin add karna ho to yahan ek line aur add karke dobara Run karein)
insert into public.admins (email) values
    ('contactus@pakpani.co.uk'),
    ('mrbulla602@gmail.com')
on conflict (email) do nothing;


-- Kya login hua user admin hai? (RLS policies isay use karti hain)
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
    select exists (
        select 1 from public.admins
        where lower(email) = lower(coalesce(auth.jwt() ->> 'email', ''))
    );
$$;

revoke all on function public.is_admin() from public;
grant execute on function public.is_admin() to anon, authenticated;


-- ---------------------------------------------------------------------
-- 2. MESSAGES: website ke contact form se aane wale messages
-- ---------------------------------------------------------------------
create table if not exists public.messages (
    id         uuid primary key default gen_random_uuid(),
    created_at timestamptz not null default now(),
    name       text not null check (char_length(name) between 1 and 60),
    email      text not null check (char_length(email) between 3 and 100 and email like '%_@_%'),
    subject    text check (subject is null or char_length(subject) <= 120),
    message    text not null check (char_length(message) between 1 and 3000),
    status     text not null default 'new' check (status in ('new', 'replied', 'archived'))
);

create index if not exists messages_created_at_idx on public.messages (created_at desc);


-- ---------------------------------------------------------------------
-- 3. DONATIONS: kamyab PayPal donations (baad mein PayPal se khud bharegi)
-- ---------------------------------------------------------------------
create table if not exists public.donations (
    id             uuid primary key default gen_random_uuid(),
    created_at     timestamptz not null default now(),
    provider       text not null default 'paypal',
    transaction_id text unique,
    first_name     text,
    last_name      text,
    email          text,
    amount         numeric(10, 2) not null check (amount >= 0),
    currency       text not null default 'GBP',
    status         text not null default 'completed',
    gift_aid       boolean not null default false,
    note           text,
    raw            jsonb
);

create index if not exists donations_created_at_idx on public.donations (created_at desc);


-- ---------------------------------------------------------------------
-- 4. SECURITY (Row Level Security)
--    - Koi bhi visitor message BHEJ sakta hai, lekin PARH nahi sakta
--    - Sirf admins messages aur donations dekh / badal sakte hain
-- ---------------------------------------------------------------------
alter table public.admins    enable row level security;
alter table public.messages  enable row level security;
alter table public.donations enable row level security;

-- Purani policies hata kar dobara banana (script dobara chalane ke liye)
drop policy if exists "admins: admins can read"          on public.admins;
drop policy if exists "messages: anyone can send"        on public.messages;
drop policy if exists "messages: admins can read"        on public.messages;
drop policy if exists "messages: admins can update"      on public.messages;
drop policy if exists "messages: admins can delete"      on public.messages;
drop policy if exists "donations: admins can read"       on public.donations;

create policy "admins: admins can read"
    on public.admins for select to authenticated
    using (public.is_admin());

create policy "messages: anyone can send"
    on public.messages for insert to anon, authenticated
    with check (status = 'new');

create policy "messages: admins can read"
    on public.messages for select to authenticated
    using (public.is_admin());

create policy "messages: admins can update"
    on public.messages for update to authenticated
    using (public.is_admin())
    with check (public.is_admin());

create policy "messages: admins can delete"
    on public.messages for delete to authenticated
    using (public.is_admin());

create policy "donations: admins can read"
    on public.donations for select to authenticated
    using (public.is_admin());

-- Table permissions (RLS upar wali policies ke hisaab se rows filter karta hai)
revoke all on public.admins, public.messages, public.donations from anon, authenticated;
grant insert (name, email, subject, message) on public.messages to anon, authenticated;
grant select, update (status), delete on public.messages to authenticated;
grant select on public.donations to authenticated;
grant select on public.admins to authenticated;
-- Donations sirf server (service role) likhega, jab PayPal juday ga.

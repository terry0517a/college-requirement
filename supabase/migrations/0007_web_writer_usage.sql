-- Write role the Next.js website uses for visitor counting and rate limiting,
-- plus the six tables it writes. web_writer may select/insert/update/delete on
-- these six tables only; it has no grant on any school-data table. web_reader,
-- anon and authenticated get no grant and no policy, so usage data stays private.
-- Production: the owner sets a password and LOGIN on this role in Supabase.
-- The role itself is created nologin here (no secrets in the repo).
-- Every table enables RLS with one `{table}_web_writer_all` policy.

do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'web_writer') then
    create role web_writer nologin;
  end if;
end
$$;

create table if not exists rate_limit_event (
  id bigserial primary key,
  purpose text not null,
  key char(64) not null,
  created_at timestamptz not null default now()
);
create index if not exists rate_limit_event_lookup on rate_limit_event (purpose, key, created_at);

create table if not exists visit_day (
  day date,
  visitor char(64),
  page_type text,
  views integer not null,
  primary key (day, visitor, page_type)
);

create table if not exists visit_month (
  month char(7),
  visitor char(64),
  primary key (month, visitor)
);

create table if not exists visitor_seen (
  visitor char(64) primary key,
  first_day date not null,
  country char(2)
);

-- page_type = 'all' is the day total (distinct visitors and total views).
create table if not exists usage_daily (
  day date,
  page_type text,
  visitors integer not null,
  views integer not null,
  primary key (day, page_type)
);

create table if not exists usage_monthly (
  month char(7) primary key,
  visitors integer not null
);

grant usage on schema public to web_writer;
grant select, insert, update, delete on rate_limit_event, visit_day, visit_month,
  visitor_seen, usage_daily, usage_monthly to web_writer;
grant usage, select on sequence rate_limit_event_id_seq to web_writer;

-- Supabase's default privileges grant new tables to anon and authenticated; take
-- that back so only web_writer can touch usage data (authenticated may not exist
-- on plain Postgres).
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on rate_limit_event, visit_day, visit_month, visitor_seen, usage_daily, usage_monthly from anon;
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    revoke all on rate_limit_event, visit_day, visit_month, visitor_seen, usage_daily, usage_monthly from authenticated;
  end if;
end
$$;

alter table rate_limit_event enable row level security;
alter table visit_day enable row level security;
alter table visit_month enable row level security;
alter table visitor_seen enable row level security;
alter table usage_daily enable row level security;
alter table usage_monthly enable row level security;

drop policy if exists rate_limit_event_web_writer_all on rate_limit_event;
create policy rate_limit_event_web_writer_all on rate_limit_event for all to web_writer using (true) with check (true);
drop policy if exists visit_day_web_writer_all on visit_day;
create policy visit_day_web_writer_all on visit_day for all to web_writer using (true) with check (true);
drop policy if exists visit_month_web_writer_all on visit_month;
create policy visit_month_web_writer_all on visit_month for all to web_writer using (true) with check (true);
drop policy if exists visitor_seen_web_writer_all on visitor_seen;
create policy visitor_seen_web_writer_all on visitor_seen for all to web_writer using (true) with check (true);
drop policy if exists usage_daily_web_writer_all on usage_daily;
create policy usage_daily_web_writer_all on usage_daily for all to web_writer using (true) with check (true);
drop policy if exists usage_monthly_web_writer_all on usage_monthly;
create policy usage_monthly_web_writer_all on usage_monthly for all to web_writer using (true) with check (true);

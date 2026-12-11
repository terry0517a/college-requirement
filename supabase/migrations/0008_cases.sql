-- Case submissions: visitors report their own application results.
-- case_submission, submission_rejection_daily and site_counter are written by the
-- website through web_writer (one `{table}_web_writer_all` policy each, RLS on).
-- Public pages read only the case_public view. The view runs with its owner's
-- rights (no security_invoker), so web_reader can read published rows without any
-- grant or policy on case_submission, and the view leaves out the two hash columns
-- and status. anon and authenticated get nothing on the new tables or the view.
-- web_writer also gets read-only access to institution and program so a
-- submission can be linked to them; it still cannot write school data.

create table if not exists case_submission (
  id serial primary key,
  institution_id integer not null references institution(id) on delete cascade,
  program_id integer references program(id) on delete set null,
  major_text text,
  apply_year integer not null,
  channel text not null check (channel in (
    'tw_apply', 'tw_star', 'tw_exam', 'tw_other',
    'us_ed', 'us_ea', 'us_rd', 'us_rolling', 'us_transfer', 'us_other')),
  result text not null check (result in ('admitted', 'waitlisted', 'rejected')),
  scores jsonb not null default '{}',
  projects_text text,
  experiences_text text,
  story text,
  status text not null default 'published' check (status in ('published', 'hidden')),
  manage_token_hash char(64) not null unique,
  content_hash char(64) not null unique,
  created_at timestamptz not null default now(),
  status_changed_at timestamptz
);
create index if not exists case_submission_institution_created on case_submission (institution_id, created_at desc);
create index if not exists case_submission_program on case_submission (program_id);
create index if not exists case_submission_created on case_submission (created_at desc);

create table if not exists submission_rejection_daily (
  day date,
  reason text,
  count integer not null,
  primary key (day, reason)
);

create table if not exists site_counter (
  key text primary key,
  value bigint not null
);
insert into site_counter (key, value) values ('cases_submitted', 0) on conflict (key) do nothing;

create or replace view case_public with (security_barrier) as
  select id, institution_id, program_id, major_text, apply_year, channel, result,
         scores, projects_text, experiences_text, story, created_at
  from case_submission
  where status = 'published';

grant usage on schema public to web_writer;
grant select, insert, update, delete on case_submission, submission_rejection_daily, site_counter to web_writer;
grant usage, select on sequence case_submission_id_seq to web_writer;
grant select on institution, program to web_writer;

grant usage on schema public to web_reader;
grant select on case_public to web_reader;

-- Supabase's default privileges grant new objects to anon and authenticated; take
-- that back (authenticated may not exist on plain Postgres).
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on case_submission, submission_rejection_daily, site_counter, case_public from anon;
    revoke all on sequence case_submission_id_seq from anon;
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    revoke all on case_submission, submission_rejection_daily, site_counter, case_public from authenticated;
    revoke all on sequence case_submission_id_seq from authenticated;
  end if;
end
$$;

alter table case_submission enable row level security;
alter table submission_rejection_daily enable row level security;
alter table site_counter enable row level security;

drop policy if exists case_submission_web_writer_all on case_submission;
create policy case_submission_web_writer_all on case_submission for all to web_writer using (true) with check (true);
drop policy if exists submission_rejection_daily_web_writer_all on submission_rejection_daily;
create policy submission_rejection_daily_web_writer_all on submission_rejection_daily for all to web_writer using (true) with check (true);
drop policy if exists site_counter_web_writer_all on site_counter;
create policy site_counter_web_writer_all on site_counter for all to web_writer using (true) with check (true);

drop policy if exists institution_web_writer_read on institution;
create policy institution_web_writer_read on institution for select to web_writer using (true);
drop policy if exists program_web_writer_read on program;
create policy program_web_writer_read on program for select to web_writer using (true);

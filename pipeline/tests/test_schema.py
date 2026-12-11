import pytest, psycopg
from collegedata.sources import ensure_source

USAGE_TABLES = ("rate_limit_event", "visit_day", "visit_month", "visitor_seen", "usage_daily", "usage_monthly")
DATA_TABLES = ("source", "institution", "program", "admission_stat", "admission_requirement",
               "cost", "strength", "field", "institution_stat", "fetch_log", "cac_fetch")

def test_all_tables_exist(db):
    names = {r[0] for r in db.execute(
        "select table_name from information_schema.tables where table_schema='public'")}
    assert {"source","institution","program","admission_stat","admission_requirement",
            "cost","strength","fetch_log"} <= names

def test_institution_requires_source(db):
    with pytest.raises(psycopg.errors.NotNullViolation):
        db.execute("insert into institution(country_code,name_en,domain) values ('TW','X','x.edu.tw')")

def _public_tables(db):
    return {r[0] for r in db.execute("select tablename from pg_tables where schemaname='public'")}

def test_rls_enabled_on_every_table(db):
    rows = dict(db.execute("""select c.relname, c.relrowsecurity from pg_class c
                              join pg_namespace n on n.oid = c.relnamespace
                              where n.nspname = 'public' and c.relkind = 'r'""").fetchall())
    assert set(rows) == _public_tables(db) and {"institution_stat", "field", "fetch_log"} <= set(rows)
    assert rows == {t: True for t in rows}

def test_anon_read_policies(db):
    pol = {}
    for r in db.execute("select tablename, policyname, cmd, roles from pg_policies where schemaname='public'"):
        pol.setdefault(r[0], set()).add((r[1], r[2], tuple(r[3])))
    assert "fetch_log" not in pol
    for t in _public_tables(db) - {"fetch_log", "cac_fetch", *USAGE_TABLES}:
        assert pol.get(t) == {
            (f"{t}_anon_read", "SELECT", ("anon",)),
            (f"{t}_web_reader_read", "SELECT", ("web_reader",)),
        }, t

def test_openalex_id_unique(db):
    sid = db.execute("insert into source(code,name,url) values('s','s','u') returning id").fetchone()[0]
    sql = """insert into institution(country_code,name_en,domain,openalex_id,source_id,source_url,fetched_at)
             values ('TW','X',%s,'https://openalex.org/I1',%s,'u',now())"""
    db.execute(sql, ("a.edu.tw", sid))
    with pytest.raises(psycopg.errors.UniqueViolation):
        db.execute(sql, ("b.edu.tw", sid))


def test_0003_columns_and_tables(db):
    names = {r[0] for r in db.execute(
        "select table_name from information_schema.tables where table_schema='public'")}
    assert {"field", "institution_stat"} <= names
    cols = {r[0] for r in db.execute(
        "select column_name from information_schema.columns where table_name='institution'")}
    assert {"scorecard_id", "city", "region"} <= cols
    assert db.execute("select count(*) from field").fetchone()[0] == 19
    assert db.execute("select is_nullable from information_schema.columns "
                      "where table_name='admission_stat' and column_name='admitted_count'").fetchone()[0] == "YES"

def test_program_code_unique_per_institution(db):
    sid = ensure_source(db, "hipo")
    iid = db.execute("insert into institution(country_code,name_en,domain,source_id,source_url,fetched_at) "
                     "values ('US','X','x.edu',%s,'u',now()) returning id", (sid,)).fetchone()[0]
    db.execute("insert into program(institution_id,code,name_en,source_id,source_url,fetched_at) values (%s,'11','CS',%s,'u',now())", (iid, sid))
    with pytest.raises(psycopg.errors.UniqueViolation):
        db.execute("insert into program(institution_id,code,name_en,source_id,source_url,fetched_at) values (%s,'11','CS',%s,'u',now())", (iid, sid))

def test_program_field_code_must_exist(db):
    sid = ensure_source(db, "hipo")
    iid = db.execute("insert into institution(country_code,name_en,domain,source_id,source_url,fetched_at) "
                     "values ('US','X','x.edu',%s,'u',now()) returning id", (sid,)).fetchone()[0]
    with pytest.raises(psycopg.errors.ForeignKeyViolation):
        db.execute("insert into program(institution_id,code,field_code,source_id,source_url,fetched_at) values (%s,'99','nope',%s,'u',now())", (iid, sid))


def test_admission_stat_has_sieve_column(db):
    cols = {r[0] for r in db.execute("select column_name from information_schema.columns where table_name='admission_stat'")}
    assert "sieve" in cols


def test_cac_fetch_table_and_unique(db):
    db.execute("insert into cac_fetch (job, roc_year, school_code, url, status, fetched_at) values ('cac_sieve', 115, '001', 'u', 'done', now())")
    with pytest.raises(psycopg.errors.UniqueViolation):
        with db.transaction():
            db.execute("insert into cac_fetch (job, roc_year, school_code, url, status, fetched_at) values ('cac_sieve', 115, '001', 'u2', 'failed', now())")


def test_cac_fetch_has_no_anon_policy(db):
    n = db.execute("select count(*) from pg_policies where tablename = 'cac_fetch'").fetchone()[0]
    assert n == 0


def test_cac_source_entry_loads(db):
    assert ensure_source(db, "cac") > 0


def test_web_reader_can_read_data_tables(db):
    db.execute("set local role web_reader")
    for t in ("institution", "program", "admission_stat", "admission_requirement", "cost",
              "strength", "field", "institution_stat", "source"):
        db.execute(f"select count(*) from {t}")

@pytest.mark.parametrize("table", ["fetch_log", "cac_fetch"])
def test_web_reader_cannot_read_private_tables(db, table):
    db.execute("set local role web_reader")
    with pytest.raises(psycopg.errors.InsufficientPrivilege):
        db.execute(f"select count(*) from {table}")

def test_web_reader_cannot_write(db):
    db.execute("set local role web_reader")
    with pytest.raises(psycopg.errors.InsufficientPrivilege):
        db.execute("insert into field(code,name_zh,name_en,sort) values ('x','x','x',99)")

def test_web_reader_does_not_inherit_anon(db):
    n = db.execute(
        "select count(*) from pg_auth_members m join pg_roles r on r.oid = m.roleid"
        " join pg_roles u on u.oid = m.member where r.rolname = 'anon' and u.rolname = 'web_reader'"
    ).fetchone()[0]
    assert n == 0


def test_web_reader_is_not_privileged(db):
    row = db.execute("select rolsuper, rolbypassrls from pg_roles where rolname='web_reader'").fetchone()
    assert row == (False, False)


def test_every_public_table_has_rls(db):
    # web_reader gets explicit grants plus per-table RLS policies, so RLS is
    # what keeps private tables private and all tables read-only on any platform.
    rows = db.execute(
        "select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace"
        " where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity"
    ).fetchall()
    assert rows == []


def test_web_writer_can_write_usage_tables(db):
    db.execute("set local role web_writer")
    db.execute("insert into visit_day(day, visitor, page_type, views) values ('2026-12-01', repeat('a',64), 'home', 1)")
    db.execute("insert into rate_limit_event(purpose, key) values ('login_fail', repeat('b',64))")
    for t in USAGE_TABLES:
        db.execute(f"select count(*) from {t}")
        db.execute(f"delete from {t}")

@pytest.mark.parametrize("table", DATA_TABLES)
def test_web_writer_cannot_write_data_tables(db, table):
    db.execute("set local role web_writer")
    with pytest.raises(psycopg.errors.InsufficientPrivilege):
        db.execute(f"delete from {table}")

@pytest.mark.parametrize("table", USAGE_TABLES)
def test_web_reader_cannot_read_usage_tables(db, table):
    db.execute("set local role web_reader")
    with pytest.raises(psycopg.errors.InsufficientPrivilege):
        db.execute(f"select count(*) from {table}")

def test_web_writer_is_not_privileged(db):
    row = db.execute("select rolsuper, rolbypassrls, rolcanlogin from pg_roles where rolname='web_writer'").fetchone()
    assert row == (False, False, False)

def test_usage_tables_only_have_writer_policy(db):
    for t in USAGE_TABLES:
        rows = db.execute("select policyname, cmd, roles from pg_policies where tablename=%s", (t,)).fetchall()
        assert rows == [(f"{t}_web_writer_all", "ALL", ["web_writer"])], t

@pytest.mark.parametrize("table", USAGE_TABLES)
def test_anon_cannot_read_usage_tables(db, table):
    # On Supabase anon can use the public schema; grant that here (rolled back) so the
    # check reaches the table privilege instead of stopping at the schema.
    db.execute("grant usage on schema public to anon")
    db.execute("set local role anon")
    with pytest.raises(psycopg.errors.InsufficientPrivilege):
        db.execute(f"select count(*) from {table}")

def test_usage_tables_grant_nothing_to_anon_or_authenticated(db):
    rows = db.execute(
        "select table_name, grantee from information_schema.role_table_grants"
        " where table_schema = 'public' and table_name = any(%s) and grantee in ('anon', 'authenticated')",
        (list(USAGE_TABLES),)).fetchall()
    assert rows == []

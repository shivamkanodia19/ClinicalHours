#!/usr/bin/env python3
"""Run a pgTAP test file against the linked project BEFORE its migration is applied, in one transaction that always rolls back.

  python3 scripts/run-sql-test-rolled-back.py supabase/migrations/20261214000100_listing_stickiness.sql supabase/tests/listing_stickiness.test.sql

Builds BEGIN; <migration> <test body>; then raises an exception carrying the TAP totals (so the transaction cannot commit
and the numbers are visible), and runs it with `supabase db query --linked`. Nothing persists.
"""
import re, subprocess, sys, tempfile, os

mig, test = sys.argv[1], sys.argv[2]
body = open(test).read()
body = re.sub(r"\A.*?^BEGIN;\s*$", "", body, count=1, flags=re.S | re.M)
body = re.sub(r"^SELECT \* FROM finish\(\);.*\Z", "", body, flags=re.S | re.M)
# capture each assertion's TAP line so failures can be named in the final message
body = re.sub(r"^SELECT (ok|is|isnt|throws_ok|lives_ok)\(", r"INSERT INTO pg_temp.tap_out(line) SELECT \1(", body, flags=re.M)
summary = ("DO $$ DECLARE n int; bad int; msgs text; BEGIN "
           "n := extensions._get('curr_test'); bad := extensions._get('failed'); "
           "SELECT string_agg(line, ' | ') INTO msgs FROM pg_temp.tap_out WHERE line LIKE 'not ok%'; "
           "RAISE EXCEPTION 'TAP SUMMARY (rolled back): % tests, % failed. %', n, bad, coalesce(msgs, ''); END $$;")
sql = "BEGIN;\n" + open(mig).read() + "\nCREATE TEMP TABLE tap_out (line text); GRANT ALL ON tap_out TO PUBLIC;\n" + body + "\n" + summary + "\nROLLBACK;\n"
fd, path = tempfile.mkstemp(suffix=".sql")
os.write(fd, sql.encode()); os.close(fd)
out = subprocess.run(["supabase", "db", "query", "--linked", "--project-ref", "txtzthvqbmcfciujrbpk", "-f", path], capture_output=True, text=True)
print((out.stdout + out.stderr)[-3000:])
os.unlink(path)

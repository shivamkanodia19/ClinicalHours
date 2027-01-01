-- The crawl heartbeat (role crawler_writer) reads directory.meta.refreshed_at. It has SELECT on the table, but row level
-- security is on and no policy names it, so it saw no row and reported "the directory refresh has never succeeded" every day.
-- Read only, this one role. Idempotent.
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'crawler_writer') then
    alter table directory.meta enable row level security;
    drop policy if exists crawler_writer_reads_meta on directory.meta;
    create policy crawler_writer_reads_meta on directory.meta for select to crawler_writer using (true);
  end if;
end $$;

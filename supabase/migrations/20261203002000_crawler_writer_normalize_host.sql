-- The crawl views call directory.normalize_host(); crawler_writer needs to execute it (it is IMMUTABLE and reads nothing).
GRANT USAGE ON SCHEMA directory TO crawler_writer;
GRANT EXECUTE ON FUNCTION directory.normalize_host(text) TO crawler_writer;

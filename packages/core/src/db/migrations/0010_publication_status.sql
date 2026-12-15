-- Whether a novel's author is still adding chapters. The site's word, read at import and
-- at each update check, is kept apart from the reader's, which wins over it; NULL in both
-- means nobody said. A novel that comes out `complete` is left out of the scheduled checks.
ALTER TABLE novels ADD COLUMN site_status TEXT
  CONSTRAINT novels_site_status_value CHECK (site_status IN ('ongoing', 'complete'));

ALTER TABLE novels ADD COLUMN reader_status TEXT
  CONSTRAINT novels_reader_status_value CHECK (reader_status IN ('ongoing', 'complete'));

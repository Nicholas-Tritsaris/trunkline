-- What POST /collect adds. Earlier visits keep their rows as they are, with nothing in these.
-- The language, time zone and full browser text stay in lang, tz and ua, which /log fills too.
ALTER TABLE visits ADD COLUMN browser TEXT;
ALTER TABLE visits ADD COLUMN platform TEXT;
ALTER TABLE visits ADD COLUMN fingerprint TEXT;
ALTER TABLE visits ADD COLUMN country TEXT;
ALTER TABLE visits ADD COLUMN city TEXT;
ALTER TABLE visits ADD COLUMN state TEXT;
ALTER TABLE visits ADD COLUMN isp TEXT;
ALTER TABLE visits ADD COLUMN lat REAL;
ALTER TABLE visits ADD COLUMN lon REAL;
-- Empty for a visit. 'popstate' for a move back or forward within the page, which is kept but not counted as a visit.
ALTER TABLE visits ADD COLUMN event TEXT;
-- Everything that was sent and looked up, as JSON.
ALTER TABLE visits ADD COLUMN data TEXT;

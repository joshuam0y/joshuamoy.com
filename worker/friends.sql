-- Other people's pages. Joshua's own goals stay in docs (goals.sql), so nothing here can touch them.
CREATE TABLE IF NOT EXISTS people (id TEXT PRIMARY KEY, name TEXT NOT NULL, salt TEXT NOT NULL, pass TEXT NOT NULL, made INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS invites (token TEXT PRIMARY KEY, who TEXT, until INTEGER NOT NULL); -- who: set for a new password, empty for a new person
CREATE TABLE IF NOT EXISTS theirs (who TEXT NOT NULL, path TEXT NOT NULL, body TEXT NOT NULL, PRIMARY KEY (who, path));
ALTER TABLE visits ADD COLUMN who TEXT NOT NULL DEFAULT '';

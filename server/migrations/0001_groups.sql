-- Codes and tokens are stored only as hashes, so a leaked database lets nobody in.
CREATE TABLE groups (
  id TEXT PRIMARY KEY,
  code_hash TEXT NOT NULL UNIQUE
);

CREATE TABLE members (
  id TEXT PRIMARY KEY,
  group_id TEXT NOT NULL REFERENCES groups (id),
  name TEXT NOT NULL,
  token_hash TEXT NOT NULL UNIQUE,
  joined_at INTEGER NOT NULL
);
CREATE INDEX members_by_group ON members (group_id);

CREATE TABLE covers (
  id TEXT PRIMARY KEY,
  group_id TEXT NOT NULL REFERENCES groups (id),
  member_id TEXT NOT NULL REFERENCES members (id),
  uri TEXT NOT NULL,
  kind TEXT NOT NULL,
  title TEXT NOT NULL,
  artist TEXT NOT NULL,
  cover TEXT NOT NULL,
  version TEXT NOT NULL,
  shared_at INTEGER NOT NULL,
  UNIQUE (member_id, uri)
);
CREATE INDEX covers_by_group ON covers (group_id, shared_at);

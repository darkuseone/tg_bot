-- Personal course copies (buyer's Telegram ID written into the files).
-- Additive only: existing users, purchases and PIXEL VERSE files are untouched.
CREATE TABLE personal_files (
  user_id INTEGER NOT NULL,
  product TEXT NOT NULL,
  version TEXT NOT NULL,
  file_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (user_id, product, version)
);

-- Lease so the webhook and the cron never build the same copy twice at once.
ALTER TABLE purchases ADD COLUMN delivery_lease TEXT;

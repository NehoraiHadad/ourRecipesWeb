-- Older menus and clients have no fingerprint and remain valid.
ALTER TABLE "menus" ADD COLUMN IF NOT EXISTS "save_fingerprint" VARCHAR(64);
CREATE UNIQUE INDEX IF NOT EXISTS "menus_save_fingerprint_key" ON "menus" ("save_fingerprint");

ALTER TABLE "recipes"
  ADD COLUMN IF NOT EXISTS "source_photo_key" TEXT,
  ADD COLUMN IF NOT EXISTS "source_photo_url" VARCHAR(500),
  ADD COLUMN IF NOT EXISTS "source_photo_revision" TEXT;

-- Older Telethon imports named channel photos after the recipe's Telegram id.
UPDATE "recipes"
SET "source_photo_url" = "image_url"
WHERE "source_channel" = 'old'
  AND "source_photo_url" IS NULL
  AND "source_photo_revision" IS NULL
  AND "image_url" ~ ('/recipes/' || "telegram_id"::text || '-[a-zA-Z0-9]+[.]jpg$');

-- Read-only menu links remain independent of the opt-in collaborative checklist.
ALTER TABLE "menus" ADD COLUMN IF NOT EXISTS "shopping_link_hash" VARCHAR(64);
CREATE UNIQUE INDEX IF NOT EXISTS "menus_shopping_link_hash_key" ON "menus" ("shopping_link_hash");
ALTER TABLE "shopping_list_items" ADD COLUMN IF NOT EXISTS "at_home" BOOLEAN NOT NULL DEFAULT FALSE;

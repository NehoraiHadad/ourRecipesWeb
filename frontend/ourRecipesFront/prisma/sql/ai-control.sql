-- A single revision prevents a stale management tab overwriting newer choices.
CREATE TABLE IF NOT EXISTS ai_settings (
  id integer PRIMARY KEY CHECK (id = 1),
  version integer NOT NULL DEFAULT 0,
  overrides jsonb NOT NULL DEFAULT '{}',
  prices jsonb NOT NULL DEFAULT '{}'
);
INSERT INTO ai_settings(id) VALUES (1) ON CONFLICT DO NOTHING;

-- Aggregate only. No request text, photos, user identifiers or provider bodies.
CREATE TABLE IF NOT EXISTS ai_usage (
  day date NOT NULL,
  task text NOT NULL,
  model text NOT NULL,
  trial boolean NOT NULL,
  attempts integer NOT NULL,
  successes integer NOT NULL,
  duration_ms bigint NOT NULL,
  PRIMARY KEY(day, task, model, trial)
);

-- The model registry shares the settings version, so editing a stale tab
-- cannot re-enable a capability that another administrator removed.
ALTER TABLE ai_settings ADD COLUMN IF NOT EXISTS verified jsonb NOT NULL DEFAULT '[]';

-- Catalog refreshes neither change active routes nor invalidate open drafts.
CREATE TABLE IF NOT EXISTS ai_discovery (
  id integer PRIMARY KEY CHECK (id = 1),
  snapshot jsonb NOT NULL
);

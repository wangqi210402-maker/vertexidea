-- Project-private library scenes (场景参考).
CREATE TABLE IF NOT EXISTS library_scenes (
  id text PRIMARY KEY,
  org_id text NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  project_id text NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  user_id text NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  name varchar(256) NOT NULL,
  notes text,
  cover_object_key text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS library_scenes_org_project_idx
  ON library_scenes (org_id, project_id, created_at DESC);

CREATE TABLE IF NOT EXISTS library_scene_media (
  id text PRIMARY KEY,
  scene_id text NOT NULL REFERENCES library_scenes(id) ON DELETE CASCADE,
  org_id text NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  project_id text NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  role varchar(16) NOT NULL,
  object_key text NOT NULL,
  thumb_object_key text,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS library_scene_media_primary_uidx
  ON library_scene_media (scene_id)
  WHERE role = 'primary';

CREATE INDEX IF NOT EXISTS library_scene_media_scene_idx
  ON library_scene_media (scene_id, sort_order);

CREATE INDEX IF NOT EXISTS library_scene_media_org_project_idx
  ON library_scene_media (org_id, project_id);

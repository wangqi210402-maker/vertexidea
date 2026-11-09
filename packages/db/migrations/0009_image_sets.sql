-- Project-private image sets (template-center 套图 library).
CREATE TABLE IF NOT EXISTS image_set_groups (
  id text PRIMARY KEY,
  org_id text NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  project_id text NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  name varchar(128) NOT NULL,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS image_set_groups_org_project_name_uidx
  ON image_set_groups (org_id, project_id, name);

CREATE INDEX IF NOT EXISTS image_set_groups_org_project_idx
  ON image_set_groups (org_id, project_id, sort_order);

CREATE TABLE IF NOT EXISTS image_sets (
  id text PRIMARY KEY,
  org_id text NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  project_id text NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  user_id text NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  group_id text NOT NULL REFERENCES image_set_groups(id) ON DELETE RESTRICT,
  name varchar(256) NOT NULL,
  cover_object_key text,
  scene_count integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS image_sets_org_project_idx
  ON image_sets (org_id, project_id);

CREATE INDEX IF NOT EXISTS image_sets_org_project_group_idx
  ON image_sets (org_id, project_id, group_id);

CREATE TABLE IF NOT EXISTS image_set_scenes (
  id text PRIMARY KEY,
  set_id text NOT NULL REFERENCES image_sets(id) ON DELETE CASCADE,
  org_id text NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  project_id text NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  object_key text NOT NULL,
  thumb_object_key text,
  name varchar(256) NOT NULL,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS image_set_scenes_set_idx
  ON image_set_scenes (set_id, sort_order);

CREATE INDEX IF NOT EXISTS image_set_scenes_org_project_idx
  ON image_set_scenes (org_id, project_id);

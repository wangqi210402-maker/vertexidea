-- APIMart GPT-Image-2.6. Insert missing catalog rows only.
-- Flare is the speed default. Sunburst is the detail model used by model-studio.
-- Existing rows keep their admin price, label, and capabilities.

INSERT INTO provider_models (
  id,
  channel_id,
  modality,
  model_key,
  label,
  enabled,
  capabilities_json,
  sort,
  created_at,
  updated_at
)
SELECT
  v.id,
  'apimart',
  'image',
  v.model_key,
  v.label,
  true,
  '{
    "sizeWire": "aspect_and_resolution",
    "aspectRatios": ["auto","1:1","3:2","2:3","4:3","3:4","5:4","4:5","16:9","9:16","2:1","1:2","21:9","9:21","3:1","1:3"],
    "defaultAspectRatio": "1:1",
    "resolutions": ["1k","2k","4k"],
    "defaultResolution": "1k",
    "maxInputImages": 16
  }'::jsonb,
  v.sort,
  now(),
  now()
FROM (
  VALUES
    ('mdl_apimart_gpt-image-2.6-flare', 'gpt-image-2.6-flare', 'GPT Image 2.6 Flare', 44),
    ('mdl_apimart_gpt-image-2.6-sunburst', 'gpt-image-2.6-sunburst', 'GPT Image 2.6 Sunburst', 46)
) AS v(id, model_key, label, sort)
WHERE EXISTS (SELECT 1 FROM provider_channels WHERE id = 'apimart')
  AND NOT EXISTS (
    SELECT 1
    FROM provider_models AS pm
    WHERE pm.channel_id = 'apimart'
      AND pm.model_key = v.model_key
  );

INSERT INTO model_prices (model_id, bill_unit, points, tiers_json, note, updated_at)
SELECT
  pm.id,
  'per_image',
  2,
  '{"1k":2,"2k":2,"4k":2}'::jsonb,
  'seed default',
  now()
FROM provider_models AS pm
WHERE pm.channel_id = 'apimart'
  AND pm.model_key IN ('gpt-image-2.6-flare', 'gpt-image-2.6-sunburst')
  AND NOT EXISTS (
    SELECT 1 FROM model_prices AS mp WHERE mp.model_id = pm.id
  );

-- Resolution price cards. Existing per-call rows stay until a model lists resolutions.

ALTER TABLE model_prices ADD COLUMN IF NOT EXISTS tiers_json jsonb;

-- Image: copy the current per-call amount onto every declared resolution.
UPDATE model_prices AS mp
SET
  bill_unit = 'per_image',
  tiers_json = (
    SELECT jsonb_object_agg(res.value, mp.points)
    FROM jsonb_array_elements_text(pm.capabilities_json->'resolutions') AS res(value)
  )
FROM provider_models AS pm
WHERE pm.id = mp.model_id
  AND pm.modality = 'image'
  AND jsonb_typeof(pm.capabilities_json->'resolutions') = 'array'
  AND jsonb_array_length(pm.capabilities_json->'resolutions') > 0
  AND mp.tiers_json IS NULL;

-- Video: turn the old per-call amount into a per-second rate using defaultDuration (else 5s).
UPDATE model_prices AS mp
SET
  bill_unit = 'per_second',
  points = GREATEST(
    1,
    CEIL(
      mp.points::numeric
      / COALESCE(
          NULLIF((pm.capabilities_json->>'defaultDuration')::numeric, 0),
          5
        )
    )
  )::int,
  tiers_json = (
    SELECT jsonb_object_agg(
      res.value,
      GREATEST(
        1,
        CEIL(
          mp.points::numeric
          / COALESCE(
              NULLIF((pm.capabilities_json->>'defaultDuration')::numeric, 0),
              5
            )
        )
      )::int
    )
    FROM jsonb_array_elements_text(pm.capabilities_json->'resolutions') AS res(value)
  )
FROM provider_models AS pm
WHERE pm.id = mp.model_id
  AND pm.modality = 'video'
  AND jsonb_typeof(pm.capabilities_json->'resolutions') = 'array'
  AND jsonb_array_length(pm.capabilities_json->'resolutions') > 0
  AND mp.tiers_json IS NULL;

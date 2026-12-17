-- Restore visibility of processed active versions for lessons published before
-- the publication transaction started marking material versions as published.
UPDATE material_versions AS version
SET published_at = COALESCE(lesson.published_at, version.uploaded_at)
FROM learning_materials AS material
JOIN lessons AS lesson ON lesson.id = material.lesson_id
WHERE material.active_version_id = version.id
  AND version.material_id = material.id
  AND material.status = 'PUBLISHED'
  AND lesson.status = 'PUBLISHED'
  AND version.processing_status = 'PROCESSED'
  AND version.published_at IS NULL;

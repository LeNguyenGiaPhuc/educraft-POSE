-- Preserve the uploaded filename per version. Legacy rows keep NULL and use
-- learning_materials.file_name as a display fallback; no names are invented.
ALTER TABLE "material_versions" ADD COLUMN "file_name" TEXT;

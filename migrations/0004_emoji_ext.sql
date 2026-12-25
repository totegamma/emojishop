-- R2 のキーと公開 URL の拡張子 (png / gif / webp / svg)
ALTER TABLE emoji ADD COLUMN ext TEXT NOT NULL DEFAULT 'png';

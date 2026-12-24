ALTER TABLE commentary ADD COLUMN generation_mode TEXT NOT NULL DEFAULT 'selection'
    CHECK(generation_mode IN ('selection','natural'));
ALTER TABLE commentary ADD COLUMN template TEXT;
ALTER TABLE commentary ADD CONSTRAINT natural_commentary_has_template
    CHECK(generation_mode<>'natural' OR template IS NOT NULL);

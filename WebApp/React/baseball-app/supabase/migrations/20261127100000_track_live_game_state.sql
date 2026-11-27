ALTER TABLE public.current_count
    ADD COLUMN IF NOT EXISTS home_batting_order integer NOT NULL DEFAULT 1
        CHECK (home_batting_order > 0),
    ADD COLUMN IF NOT EXISTS away_batting_order integer NOT NULL DEFAULT 1
        CHECK (away_batting_order > 0),
    ADD COLUMN IF NOT EXISTS first_base_runner varchar(100) NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS second_base_runner varchar(100) NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS third_base_runner varchar(100) NOT NULL DEFAULT '';

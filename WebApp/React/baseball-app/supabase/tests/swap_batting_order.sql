BEGIN;

INSERT INTO auth.users (id) VALUES ('f1139f5d-76b8-405e-8aa2-7783e17b7059');
INSERT INTO auth.users (id) VALUES ('f1139f5d-76b8-405e-8aa2-7783e17b7060');
SELECT set_config('request.jwt.claim.sub', 'f1139f5d-76b8-405e-8aa2-7783e17b7059', true);

INSERT INTO public.games (id, game_date, home_team, away_team, created_by)
VALUES (990101, CURRENT_DATE, 'Home', 'Away', auth.uid()),
       (990102, CURRENT_DATE, 'Other home', 'Other away', auth.uid()),
       (990103, CURRENT_DATE, 'Finished home', 'Finished away', auth.uid()),
       (990104, CURRENT_DATE, 'Legacy home', 'Legacy away', auth.uid()),
       (990105, CURRENT_DATE, 'Different home', 'Different away', 'f1139f5d-76b8-405e-8aa2-7783e17b7060');
UPDATE public.games SET status = 'completed' WHERE id = 990103;
UPDATE public.games SET play_started = true WHERE id = 990104;

INSERT INTO public.game_lineups (id, game_id, team, batting_order, player_name, position)
VALUES (990101, 990101, 'home', 1, 'Home one', '投手'),
       (990102, 990101, 'home', 3, 'Home three', '捕手'),
       (990103, 990101, 'away', 1, 'Away one', '投手'),
       (990104, 990101, 'away', 2, 'Away two', '捕手');

INSERT INTO public.game_lineup_changes (id, game_id, lineup_id, change_type, inning_top)
VALUES (990101, 990101, 990101, 'position_change', true);

SET LOCAL ROLE authenticated;

DO $$
DECLARE
    result jsonb;
BEGIN
    result := public.swap_batting_order(990101, 'Home', 'Away');
    IF result->'game'->>'home_team' <> 'Away'
       OR result->'game'->>'away_team' <> 'Home'
       OR jsonb_array_length(result->'lineups') <> 4 THEN
        RAISE EXCEPTION 'Teams or returned lineups were not swapped';
    END IF;
    IF EXISTS (
        SELECT 1 FROM public.game_lineups
        WHERE game_id = 990101 AND (
            (id = 990101 AND (team <> 'away' OR batting_order <> 1))
            OR (id = 990102 AND (team <> 'away' OR batting_order <> 3))
            OR (id = 990103 AND (team <> 'home' OR batting_order <> 1))
            OR (id = 990104 AND (team <> 'home' OR batting_order <> 2))
        )
    ) OR NOT EXISTS (
        SELECT 1 FROM public.game_lineup_changes WHERE id = 990101 AND lineup_id = 990101
    ) THEN
        RAISE EXCEPTION 'Lineup identity, order or change history was not preserved';
    END IF;

    BEGIN
        PERFORM public.swap_batting_order(990101, 'Home', 'Away');
        RAISE EXCEPTION 'Expected stale team names to be rejected';
    EXCEPTION WHEN raise_exception THEN
        IF SQLERRM NOT LIKE '%チーム情報が変更されました%' THEN RAISE; END IF;
    END;

    PERFORM public.swap_batting_order(990101, 'Away', 'Home');
    IF NOT EXISTS (
        SELECT 1 FROM public.game_lineups WHERE id = 990101 AND team = 'home' AND batting_order = 1
    ) THEN
        RAISE EXCEPTION 'Second swap did not restore the lineup';
    END IF;

    INSERT INTO public.current_count (id, game_id, inning, is_top_inning)
    VALUES (1, 990101, 1, true);
    IF NOT (SELECT play_started FROM public.games WHERE id = 990101) THEN
        RAISE EXCEPTION 'Saving a count did not mark the game as started';
    END IF;
    BEGIN
        UPDATE public.games SET play_started = false WHERE id = 990101;
        RAISE EXCEPTION 'Expected the start marker reset to be rejected';
    EXCEPTION WHEN raise_exception THEN
        IF SQLERRM NOT LIKE '%開始状態は取り消せません%' THEN RAISE; END IF;
    END;
    BEGIN
        PERFORM public.swap_batting_order(990101, 'Home', 'Away');
        RAISE EXCEPTION 'Expected a started game to be rejected';
    EXCEPTION WHEN raise_exception THEN
        IF SQLERRM NOT LIKE '%試合開始後%' THEN RAISE; END IF;
    END;

    PERFORM public.swap_batting_order(990102, 'Other home', 'Other away');

    INSERT INTO public.batter_records (id, game_id, player_name, team)
    VALUES (990101, 990102, 'Batter', 'away');
    IF NOT (SELECT play_started FROM public.games WHERE id = 990102) THEN
        RAISE EXCEPTION 'A plate appearance did not mark the game as started';
    END IF;

    BEGIN
        PERFORM public.swap_batting_order(990103, 'Finished home', 'Finished away');
        RAISE EXCEPTION 'Expected a completed game to be rejected';
    EXCEPTION WHEN raise_exception THEN
        IF SQLERRM NOT LIKE '%試合開始後%' THEN RAISE; END IF;
    END;
    BEGIN
        PERFORM public.swap_batting_order(990104, 'Legacy home', 'Legacy away');
        RAISE EXCEPTION 'Expected an existing game to be rejected';
    EXCEPTION WHEN raise_exception THEN
        IF SQLERRM NOT LIKE '%試合開始後%' THEN RAISE; END IF;
    END;
    BEGIN
        PERFORM public.swap_batting_order(990105, 'Different home', 'Different away');
        RAISE EXCEPTION 'Expected another user''s game to be rejected';
    EXCEPTION WHEN raise_exception THEN
        IF SQLERRM NOT LIKE '%権限がありません%' THEN RAISE; END IF;
    END;
END;
$$;

ROLLBACK;

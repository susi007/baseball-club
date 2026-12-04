BEGIN;

INSERT INTO auth.users (id) VALUES ('f1139f5d-76b8-405e-8aa2-7783e17b7059');
SELECT set_config('request.jwt.claim.sub', 'f1139f5d-76b8-405e-8aa2-7783e17b7059', true);

INSERT INTO public.games (id, game_date, home_team, away_team, created_by)
VALUES (990201, CURRENT_DATE, 'Home', 'Away', auth.uid()),
       (990202, CURRENT_DATE, 'Home', 'Away', auth.uid());

SET LOCAL ROLE authenticated;

DO $$
DECLARE
    result jsonb;
    set_id bigint;
BEGIN
    result := public.save_named_lineup(
        990201, 'home', 'Memo test',
        '[{"batting_order":1,"player_name":"Player A","position":"投手","is_active":true,"memo":"試合用メモ"}]'::jsonb
    );
    set_id := (result->>'set_id')::bigint;
    IF result->'lineups'->0->>'memo' <> '試合用メモ' THEN
        RAISE EXCEPTION 'Memo was not returned after saving';
    END IF;

    PERFORM public.apply_lineup_set(990202, 'home', set_id);
    IF (SELECT memo FROM public.game_lineups WHERE game_id = 990202 AND batting_order = 1) <> '' THEN
        RAISE EXCEPTION 'Memo leaked into another game through the saved lineup';
    END IF;
    PERFORM public.apply_lineup_set(990201, 'home', set_id);
    IF (SELECT memo FROM public.game_lineups WHERE game_id = 990201 AND batting_order = 1) <> '試合用メモ' THEN
        RAISE EXCEPTION 'Applying the same player lost the game memo';
    END IF;

    PERFORM public.save_named_lineup(
        990201, 'home', 'Legacy client',
        '[{"batting_order":1,"player_name":"Player A","position":"捕手","is_active":true}]'::jsonb
    );
    IF (SELECT memo FROM public.game_lineups WHERE game_id = 990201 AND batting_order = 1) <> '試合用メモ' THEN
        RAISE EXCEPTION 'A legacy client erased an existing memo';
    END IF;

    PERFORM public.save_named_lineup(
        990202, 'home', 'Different player',
        '[{"batting_order":1,"player_name":"Player B","position":"捕手","is_active":true,"memo":"別の試合のメモ"}]'::jsonb
    );
    PERFORM public.apply_lineup_set(990202, 'home', set_id);
    IF (SELECT memo FROM public.game_lineups WHERE game_id = 990202 AND batting_order = 1) <> '' THEN
        RAISE EXCEPTION 'Replacing a player kept the previous player''s memo';
    END IF;

    PERFORM public.save_named_lineup(
        990201, 'home', 'Clear memo',
        '[{"batting_order":1,"player_name":"Player A","position":"投手","is_active":true,"memo":""}]'::jsonb
    );
    IF (SELECT memo FROM public.game_lineups WHERE game_id = 990201 AND batting_order = 1) <> '' THEN
        RAISE EXCEPTION 'Clearing a memo failed';
    END IF;
END;
$$;

ROLLBACK;

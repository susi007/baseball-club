BEGIN;

INSERT INTO auth.users (id) VALUES
    ('f1139f5d-76b8-405e-8aa2-7783e17b7059'),
    ('f1139f5d-76b8-405e-8aa2-7783e17b7060');
SELECT set_config('request.jwt.claim.sub', 'f1139f5d-76b8-405e-8aa2-7783e17b7059', true);
INSERT INTO public.games (id, game_date, home_team, away_team, created_by)
VALUES (990401, CURRENT_DATE, 'Home', 'Away', auth.uid()),
       (990402, CURRENT_DATE, 'Home', 'Away', auth.uid());

SET LOCAL ROLE authenticated;

DO $$
DECLARE
    result jsonb;
    v_set_id bigint;
    rows_initial jsonb := '[
      {"batting_order":1,"player_name":"Player A","position":"投手","is_active":true,"memo":"初回"},
      {"batting_order":10,"player_name":"Bench A","position":"捕手","is_active":false,"memo":""}
    ]'::jsonb;
    rows_updated jsonb := '[
      {"batting_order":1,"player_name":"Player B","position":"捕手","is_active":true,"memo":"更新"}
    ]'::jsonb;
BEGIN
    result := public.save_named_lineup_with_overwrite(
        990401, 'home', 'Shared set', rows_initial, NULL, NULL
    );
    v_set_id := (result->>'set_id')::bigint;
    IF (result->>'set_revision')::integer <> 1 THEN
        RAISE EXCEPTION 'New set revision was not returned';
    END IF;
    PERFORM public.apply_lineup_set_with_bench(990402, 'home', v_set_id);

    PERFORM set_config('request.jwt.claim.sub', 'f1139f5d-76b8-405e-8aa2-7783e17b7060', true);
    result := public.save_named_lineup_with_overwrite(
        990401, 'home', 'Shared set', rows_updated, v_set_id, 1
    );
    IF (result->>'set_id')::bigint <> v_set_id OR (result->>'set_revision')::integer <> 2
       OR (SELECT created_by FROM public.lineup_sets WHERE id = v_set_id)
          <> 'f1139f5d-76b8-405e-8aa2-7783e17b7059'::uuid
       OR (SELECT count(*) FROM public.lineup_set_players WHERE set_id = v_set_id) <> 1
       OR NOT EXISTS (
           SELECT 1 FROM public.lineup_set_players WHERE set_id = v_set_id AND player_name = 'Player B'
       )
       OR NOT EXISTS (
           SELECT 1 FROM public.game_lineups
           WHERE game_id = 990401 AND team = 'home' AND batting_order = 1
             AND player_name = 'Player B' AND memo = '更新'
       )
       OR NOT EXISTS (
           SELECT 1 FROM public.game_lineups
           WHERE game_id = 990402 AND team = 'home' AND batting_order = 1 AND player_name = 'Player A'
       ) THEN
        RAISE EXCEPTION 'Overwrite did not update only the shared set and current game';
    END IF;

    BEGIN
        PERFORM public.save_named_lineup_with_overwrite(
            990401, 'home', 'Shared set', rows_initial, v_set_id, 1
        );
        RAISE EXCEPTION 'Expected stale version to be rejected';
    EXCEPTION WHEN raise_exception THEN
        IF SQLERRM NOT LIKE '%共有オーダーが変更されました%' THEN RAISE; END IF;
    END;
    IF (SELECT revision FROM public.lineup_sets WHERE id = v_set_id) <> 2
       OR NOT EXISTS (SELECT 1 FROM public.lineup_set_players WHERE set_id = v_set_id AND player_name = 'Player B') THEN
        RAISE EXCEPTION 'Stale overwrite changed the set';
    END IF;

    BEGIN
        PERFORM public.save_named_lineup_with_overwrite(
            990401, 'home', 'Shared set',
            '[{"batting_order":1,"player_name":"","position":"投手","is_active":true}]'::jsonb,
            v_set_id, 2
        );
        RAISE EXCEPTION 'Expected invalid rows to be rejected';
    EXCEPTION WHEN check_violation THEN
        NULL;
    END;
    IF (SELECT revision FROM public.lineup_sets WHERE id = v_set_id) <> 2
       OR NOT EXISTS (SELECT 1 FROM public.lineup_set_players WHERE set_id = v_set_id AND player_name = 'Player B') THEN
        RAISE EXCEPTION 'Failed overwrite did not roll back';
    END IF;

    BEGIN
        PERFORM public.save_named_lineup_with_overwrite(
            990401, 'home', 'Shared set', rows_initial, NULL, NULL
        );
        RAISE EXCEPTION 'Expected duplicate new name to be rejected';
    EXCEPTION WHEN unique_violation THEN
        NULL;
    END;

    PERFORM public.apply_lineup_set_with_bench(990402, 'home', v_set_id);
    IF NOT EXISTS (
        SELECT 1 FROM public.game_lineups
        WHERE game_id = 990402 AND team = 'home' AND batting_order = 1 AND player_name = 'Player B'
    ) THEN
        RAISE EXCEPTION 'Applying an overwritten set did not use updated players';
    END IF;
END;
$$;

ROLLBACK;

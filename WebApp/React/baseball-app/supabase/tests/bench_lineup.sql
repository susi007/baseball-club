BEGIN;

INSERT INTO auth.users (id) VALUES ('f1139f5d-76b8-405e-8aa2-7783e17b7059');
SELECT set_config('request.jwt.claim.sub', 'f1139f5d-76b8-405e-8aa2-7783e17b7059', true);
INSERT INTO public.games (id, game_date, home_team, away_team, created_by)
VALUES (990301, CURRENT_DATE, 'Home', 'Away', auth.uid()),
       (990302, CURRENT_DATE, 'Home', 'Away', auth.uid());

SET LOCAL ROLE authenticated;

DO $$
DECLARE
    result jsonb;
    bench_set_id bigint;
    old_set_id bigint;
BEGIN
    result := public.save_named_lineup_with_bench(
        990301, 'home', 'Bench test',
        '[
            {"batting_order":1,"player_name":"Starter","position":"投手","is_active":true,"memo":"試合用"},
            {"batting_order":10,"player_name":"Bench A","position":"捕手","is_active":false,"memo":"ベンチ用"},
            {"batting_order":12,"player_name":"Bench B","position":"投手","is_active":false,"memo":""}
        ]'::jsonb
    );
    bench_set_id := (result->>'set_id')::bigint;
    IF (SELECT count(*) FROM public.lineup_set_players WHERE set_id = bench_set_id) <> 3
       OR NOT EXISTS (
           SELECT 1 FROM public.game_lineups
           WHERE game_id = 990301 AND batting_order = 10 AND NOT is_active AND memo = 'ベンチ用'
       ) THEN
        RAISE EXCEPTION 'Bench was not saved to game and lineup set';
    END IF;

    PERFORM public.apply_lineup_set_with_bench(990302, 'away', bench_set_id);
    IF (SELECT count(*) FROM public.game_lineups WHERE game_id = 990302 AND team = 'away') <> 3
       OR NOT EXISTS (
           SELECT 1 FROM public.game_lineups
           WHERE game_id = 990302 AND team = 'away' AND batting_order = 10
             AND player_name = 'Bench A' AND NOT is_active AND memo = ''
       ) THEN
        RAISE EXCEPTION 'Bench set was not applied or leaked a game memo';
    END IF;
    PERFORM public.apply_lineup_set_with_bench(990301, 'home', bench_set_id);
    IF (SELECT memo FROM public.game_lineups
        WHERE game_id = 990301 AND team = 'home' AND batting_order = 10) <> 'ベンチ用' THEN
        RAISE EXCEPTION 'Reapplying the same bench player lost the memo';
    END IF;

    result := public.save_named_lineup(
        990301, 'away', 'Starter only',
        '[{"batting_order":1,"player_name":"Starter","position":"投手","is_active":true}]'::jsonb
    );
    old_set_id := (result->>'set_id')::bigint;
    PERFORM public.apply_lineup_set_with_bench(990301, 'home', old_set_id);
    IF EXISTS (SELECT 1 FROM public.game_lineups
               WHERE game_id = 990301 AND team = 'home' AND batting_order > 9)
       OR (SELECT count(*) FROM public.game_lineups WHERE game_id = 990302 AND team = 'away') <> 3 THEN
        RAISE EXCEPTION 'Applying a starter-only set did not replace only the chosen team';
    END IF;

    DELETE FROM public.game_lineups
    WHERE game_id = 990302 AND team = 'away' AND batting_order = 10;
    IF EXISTS (SELECT 1 FROM public.game_lineups
               WHERE game_id = 990302 AND team = 'away' AND batting_order = 10)
       OR NOT EXISTS (SELECT 1 FROM public.game_lineups
                      WHERE game_id = 990302 AND team = 'away' AND batting_order = 12) THEN
        RAISE EXCEPTION 'Deleting one bench player affected the wrong lineup';
    END IF;
END;
$$;

ROLLBACK;

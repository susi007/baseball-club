BEGIN;

INSERT INTO auth.users (id) VALUES ('f1139f5d-76b8-405e-8aa2-7783e17b7070');
SELECT set_config('request.jwt.claim.sub', 'f1139f5d-76b8-405e-8aa2-7783e17b7070', true);

INSERT INTO public.games (id, game_date, home_team, away_team, status, created_by)
VALUES (990701, CURRENT_DATE, 'Home', 'Away', 'in_progress', auth.uid());

INSERT INTO public.game_lineups (id, game_id, team, batting_order, player_name, position, is_active)
VALUES (990701, 990701, 'home', 1, 'Starting pitcher', '投手', true),
       (990702, 990701, 'home', 2, 'Starting catcher', '捕手', true),
       (990703, 990701, 'home', 10, 'Bench player', '指名打者', false),
       (990704, 990701, 'away', 1, 'Away player', '投手', true);

INSERT INTO public.current_count (id, game_id, inning, is_top_inning)
VALUES (1, 990701, 5, false);

SET LOCAL ROLE authenticated;

DO $$
DECLARE
    result jsonb;
BEGIN
    result := public.substitute_bench_player(990701, 'home', 990703, 990701);

    IF NOT EXISTS (
        SELECT 1 FROM public.game_lineups
        WHERE id = 990703
          AND batting_order = 1
          AND position = '投手'
          AND is_active
    ) OR NOT EXISTS (
        SELECT 1 FROM public.game_lineups
        WHERE id = 990701
          AND batting_order = 10
          AND position = '投手'
          AND NOT is_active
    ) THEN
        RAISE EXCEPTION 'The starter and bench player were not exchanged correctly';
    END IF;

    IF jsonb_array_length(result->'lineups') <> 3
       OR jsonb_array_length(result->'changes') <> 2
       OR NOT EXISTS (
           SELECT 1
           FROM public.game_lineup_changes
           WHERE game_id = 990701
             AND change_type = 'substitute_in'
             AND inning = 5
             AND inning_top = false
             AND lineup_id = 990703
             AND previous_position = '指名打者'
             AND new_position = '投手'
             AND substitute_player_name = 'Starting pitcher'
       )
       OR NOT EXISTS (
           SELECT 1
           FROM public.game_lineup_changes
           WHERE game_id = 990701
             AND change_type = 'substitute_out'
             AND inning = 5
             AND inning_top = false
             AND lineup_id = 990701
             AND substitute_player_name = 'Bench player'
       ) THEN
        RAISE EXCEPTION 'The substitution result or history was not returned correctly';
    END IF;
END;
$$;

ROLLBACK;

BEGIN;

INSERT INTO auth.users (id)
VALUES ('f1139f5d-76b8-405e-8aa2-7783e17b7071');
SELECT set_config('request.jwt.claim.sub', 'f1139f5d-76b8-405e-8aa2-7783e17b7071', true);

INSERT INTO public.games (id, game_date, home_team, away_team, status, created_by)
VALUES (990801, CURRENT_DATE, 'Home', 'Away', 'in_progress', auth.uid());

INSERT INTO public.game_lineups (id, game_id, team, batting_order, player_name, position)
VALUES (990801, 990801, 'home', 1, 'Starting pitcher', '投手'),
       (990802, 990801, 'home', 2, 'Starting catcher', '捕手'),
       (990803, 990801, 'away', 1, 'Away player', '投手');

INSERT INTO public.current_count (id, game_id, inning, is_top_inning)
VALUES (1, 990801, 3, false);

SET LOCAL ROLE authenticated;

DO $$
DECLARE
    result jsonb;
BEGIN
    result := public.swap_starter_positions(990801, 'home', 990801, 990802);

    IF NOT EXISTS (
        SELECT 1 FROM public.game_lineups
        WHERE id = 990801 AND position = '捕手'
    ) OR NOT EXISTS (
        SELECT 1 FROM public.game_lineups
        WHERE id = 990802 AND position = '投手'
    ) THEN
        RAISE EXCEPTION 'Starter positions were not swapped';
    END IF;

    IF jsonb_array_length(result->'lineups') <> 2
       OR jsonb_array_length(result->'changes') <> 2
       OR NOT EXISTS (
           SELECT 1
           FROM public.game_lineup_changes
           WHERE game_id = 990801
             AND lineup_id = 990801
             AND change_type = 'position_change'
             AND inning = 3
             AND inning_top = false
             AND previous_position = '投手'
             AND new_position = '捕手'
       )
       OR NOT EXISTS (
           SELECT 1
           FROM public.game_lineup_changes
           WHERE game_id = 990801
             AND lineup_id = 990802
             AND change_type = 'position_change'
             AND inning = 3
             AND inning_top = false
             AND previous_position = '捕手'
             AND new_position = '投手'
       ) THEN
        RAISE EXCEPTION 'The position change history was not recorded correctly';
    END IF;
END;
$$;

ROLLBACK;

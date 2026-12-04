CREATE FUNCTION public.save_current_count_with_pitch(
    p_game_id bigint,
    p_count jsonb,
    p_pitcher_name text,
    p_pitch_thrown boolean
)
RETURNS jsonb
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
    v_count public.current_count%ROWTYPE;
    v_pitcher_statistics public.pitcher_statistics%ROWTYPE;
BEGIN
    IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'Authentication required';
    END IF;

    INSERT INTO public.current_count (
        id, game_id, inning, is_top_inning, batter_name, pitcher_name,
        balls, strikes, outs, home_batting_order, away_batting_order,
        first_base_runner, second_base_runner, third_base_runner, updated_at
    ) VALUES (
        1, p_game_id, (p_count->>'inning')::integer,
        (p_count->>'is_top_inning')::boolean, p_count->>'batter_name', p_count->>'pitcher_name',
        (p_count->>'balls')::integer, (p_count->>'strikes')::integer, (p_count->>'outs')::integer,
        (p_count->>'home_batting_order')::integer, (p_count->>'away_batting_order')::integer,
        p_count->>'first_base_runner', p_count->>'second_base_runner', p_count->>'third_base_runner',
        now()
    )
    ON CONFLICT (id) DO UPDATE SET
        game_id = EXCLUDED.game_id,
        inning = EXCLUDED.inning,
        is_top_inning = EXCLUDED.is_top_inning,
        batter_name = EXCLUDED.batter_name,
        pitcher_name = EXCLUDED.pitcher_name,
        balls = EXCLUDED.balls,
        strikes = EXCLUDED.strikes,
        outs = EXCLUDED.outs,
        home_batting_order = EXCLUDED.home_batting_order,
        away_batting_order = EXCLUDED.away_batting_order,
        first_base_runner = EXCLUDED.first_base_runner,
        second_base_runner = EXCLUDED.second_base_runner,
        third_base_runner = EXCLUDED.third_base_runner,
        updated_at = EXCLUDED.updated_at
    RETURNING * INTO v_count;

    IF p_pitch_thrown
       AND nullif(btrim(p_pitcher_name), '') IS NOT NULL
       AND p_pitcher_name <> '投手未登録' THEN
        INSERT INTO public.pitcher_statistics (game_id, pitcher_name, total_pitches)
        VALUES (p_game_id, p_pitcher_name, 1)
        ON CONFLICT (game_id, pitcher_name) DO UPDATE SET
            total_pitches = public.pitcher_statistics.total_pitches + 1
        RETURNING * INTO v_pitcher_statistics;
    END IF;

    RETURN jsonb_build_object(
        'count', to_jsonb(v_count),
        'pitcher_statistics',
        CASE
            WHEN v_pitcher_statistics.id IS NULL THEN NULL
            ELSE to_jsonb(v_pitcher_statistics)
        END
    );
END;
$$;

CREATE FUNCTION public.record_batter_appearance_with_pitch(
    p_game_id bigint,
    p_team text,
    p_player_name text,
    p_result text,
    p_runs integer,
    p_count jsonb,
    p_direction text,
    p_pitcher_name text,
    p_pitch_thrown boolean
)
RETURNS jsonb
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
    v_result jsonb;
    v_pitcher_statistics public.pitcher_statistics%ROWTYPE;
BEGIN
    IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'Authentication required';
    END IF;

    v_result := public.record_batter_appearance(
        p_game_id,
        p_team,
        p_player_name,
        p_result,
        p_runs,
        p_count,
        p_direction
    );

    IF p_pitch_thrown
       AND nullif(btrim(p_pitcher_name), '') IS NOT NULL
       AND p_pitcher_name <> '投手未登録' THEN
        INSERT INTO public.pitcher_statistics (game_id, pitcher_name, total_pitches)
        VALUES (p_game_id, p_pitcher_name, 1)
        ON CONFLICT (game_id, pitcher_name) DO UPDATE SET
            total_pitches = public.pitcher_statistics.total_pitches + 1
        RETURNING * INTO v_pitcher_statistics;
    END IF;

    RETURN v_result || jsonb_build_object(
        'pitcher_statistics',
        CASE
            WHEN v_pitcher_statistics.id IS NULL THEN NULL
            ELSE to_jsonb(v_pitcher_statistics)
        END
    );
END;
$$;

REVOKE ALL ON FUNCTION public.save_current_count_with_pitch(bigint, jsonb, text, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.save_current_count_with_pitch(bigint, jsonb, text, boolean) TO authenticated;

REVOKE ALL ON FUNCTION public.record_batter_appearance_with_pitch(bigint, text, text, text, integer, jsonb, text, text, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.record_batter_appearance_with_pitch(bigint, text, text, text, integer, jsonb, text, text, boolean) TO authenticated;

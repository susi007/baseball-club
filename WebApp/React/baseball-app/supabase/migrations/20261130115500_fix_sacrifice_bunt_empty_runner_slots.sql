CREATE OR REPLACE FUNCTION public.record_sacrifice_bunt_with_pitch(
    p_game_id bigint,
    p_team text,
    p_player_name text,
    p_result text,
    p_runs integer,
    p_count jsonb,
    p_direction text,
    p_pitcher_name text,
    p_pitch_thrown boolean,
    p_runner_name text,
    p_from_base text,
    p_to_base text,
    p_success boolean
)
RETURNS jsonb
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
    v_current_count public.current_count%ROWTYPE;
    v_runner_action public.runner_actions%ROWTYPE;
    v_result jsonb;
    v_batting_team text;
    v_from_order integer;
    v_to_order integer;
BEGIN
    IF p_result IS DISTINCT FROM '犠打'
       OR p_pitch_thrown IS DISTINCT FROM true
       OR p_runner_name IS NULL OR btrim(p_runner_name) = ''
       OR p_from_base IS NULL OR p_from_base NOT IN ('first', 'second', 'third')
       OR p_to_base IS NULL OR p_to_base NOT IN ('second', 'third', 'home')
       OR p_success IS NULL THEN
        RAISE EXCEPTION 'Invalid sacrifice bunt';
    END IF;

    SELECT * INTO v_current_count
    FROM public.current_count
    WHERE id = 1 AND game_id = p_game_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Current game count not found';
    END IF;

    v_batting_team := CASE
        WHEN v_current_count.is_top_inning THEN 'away'
        ELSE 'home'
    END;
    IF p_team IS DISTINCT FROM v_batting_team THEN
        RAISE EXCEPTION 'Runner team does not match the current batting team';
    END IF;

    IF (CASE p_from_base
            WHEN 'first' THEN v_current_count.first_base_runner
            WHEN 'second' THEN v_current_count.second_base_runner
            ELSE v_current_count.third_base_runner
        END) IS DISTINCT FROM p_runner_name THEN
        RAISE EXCEPTION 'Runner is no longer on the selected base';
    END IF;

    v_from_order := CASE p_from_base
        WHEN 'first' THEN 1
        WHEN 'second' THEN 2
        ELSE 3
    END;
    v_to_order := CASE p_to_base
        WHEN 'second' THEN 2
        WHEN 'third' THEN 3
        ELSE 4
    END;
    IF v_to_order <= v_from_order THEN
        RAISE EXCEPTION 'Sacrifice bunt destination must be ahead of the runner';
    END IF;

    IF p_success AND (
        (
            p_to_base = 'second'
            AND NULLIF(btrim(v_current_count.second_base_runner), '') IS NOT NULL
        )
        OR (
            p_to_base = 'third'
            AND (
                NULLIF(btrim(v_current_count.third_base_runner), '') IS NOT NULL
                OR (
                    p_from_base = 'first'
                    AND NULLIF(btrim(v_current_count.second_base_runner), '') IS NOT NULL
                )
            )
        )
        OR (
            p_to_base = 'home'
            AND (
                (
                    p_from_base IN ('first', 'second')
                    AND NULLIF(btrim(v_current_count.third_base_runner), '') IS NOT NULL
                )
                OR (
                    p_from_base = 'first'
                    AND NULLIF(btrim(v_current_count.second_base_runner), '') IS NOT NULL
                )
            )
        )
    ) THEN
        RAISE EXCEPTION 'Sacrifice bunt path is blocked by another runner';
    END IF;

    IF p_runs IS DISTINCT FROM (
        CASE
            WHEN p_success AND p_to_base = 'home' AND v_current_count.outs < 2 THEN 1
            ELSE 0
        END
    ) THEN
        RAISE EXCEPTION 'Sacrifice bunt runs do not match the runner result';
    END IF;

    v_result := public.record_batter_appearance_with_pitch(
        p_game_id,
        p_team,
        p_player_name,
        CASE WHEN p_success THEN '犠打' ELSE '犠打失敗' END,
        p_runs,
        p_count,
        p_direction,
        p_pitcher_name,
        p_pitch_thrown
    );

    INSERT INTO public.runner_actions (
        game_id, inning, is_top_inning, team, runner_name,
        from_base, to_base, action_type, success
    ) VALUES (
        p_game_id, v_current_count.inning, v_current_count.is_top_inning, p_team,
        p_runner_name, p_from_base, p_to_base, 'sacrifice_bunt', p_success
    )
    RETURNING * INTO v_runner_action;

    RETURN v_result || jsonb_build_object('runner_action', to_jsonb(v_runner_action));
END;
$$;

REVOKE ALL ON FUNCTION public.record_sacrifice_bunt_with_pitch(bigint, text, text, text, integer, jsonb, text, text, boolean, text, text, text, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.record_sacrifice_bunt_with_pitch(bigint, text, text, text, integer, jsonb, text, text, boolean, text, text, text, boolean) TO authenticated;

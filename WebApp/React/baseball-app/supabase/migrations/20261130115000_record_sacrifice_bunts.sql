ALTER TABLE public.runner_actions
    ADD COLUMN to_base varchar(10)
        CHECK (to_base IN ('first', 'second', 'third', 'home'));

ALTER TABLE public.runner_actions
    DROP CONSTRAINT runner_actions_action_type_check;

ALTER TABLE public.runner_actions
    ADD CONSTRAINT runner_actions_action_type_check
        CHECK (action_type IN ('stolen_base', 'wild_pitch', 'passed_ball', 'sacrifice_bunt'));

CREATE OR REPLACE FUNCTION public.record_batter_appearance(
    p_game_id bigint,
    p_team text,
    p_player_name text,
    p_result text,
    p_runs integer,
    p_count jsonb,
    p_direction text
)
RETURNS jsonb
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
    v_record public.batter_records%ROWTYPE;
    v_count public.current_count%ROWTYPE;
    v_score public.game_scores%ROWTYPE;
    v_error_score public.game_scores%ROWTYPE;
    v_hits integer;
    v_inning integer;
    v_rbis integer;
    v_defense_team text;
BEGIN
    IF p_team IS NULL OR p_team NOT IN ('home', 'away')
       OR p_player_name IS NULL OR btrim(p_player_name) = ''
       OR p_result IS NULL OR p_result NOT IN (
           '単打', '二塁打', '三塁打', 'ホームラン', 'ゴロ', 'フライ',
           'アウト', '三振', '四球', 'ファール', 'エラー', '犠打', '犠打失敗'
       )
       OR p_runs IS NULL OR p_runs < 0 OR p_runs > 4
       OR (p_direction IS NOT NULL AND p_direction NOT IN (
           'レフト', 'センター', 'ライト', 'ファースト', 'セカンド',
           'ショート', 'サード', '投手', '捕手'
       )) THEN
        RAISE EXCEPTION 'Invalid plate appearance';
    END IF;

    v_hits := CASE WHEN p_result IN ('単打', '二塁打', '三塁打', 'ホームラン') THEN 1 ELSE 0 END;
    v_rbis := CASE WHEN p_result = 'エラー' THEN 0 ELSE p_runs END;

    SELECT inning INTO v_inning
    FROM public.current_count
    WHERE id = 1 AND game_id = p_game_id;
    IF v_inning IS NULL THEN
        v_inning := 1;
    END IF;

    INSERT INTO public.batter_records (
        game_id, team, player_name, at_bats, hits, singles, doubles,
        triples, home_runs, rbis, strikeouts, plate_appearances
    ) VALUES (
        p_game_id, p_team, p_player_name,
        CASE WHEN p_result IN ('四球', 'ファール', '犠打') THEN 0 ELSE 1 END,
        v_hits,
        CASE WHEN p_result = '単打' THEN 1 ELSE 0 END,
        CASE WHEN p_result = '二塁打' THEN 1 ELSE 0 END,
        CASE WHEN p_result = '三塁打' THEN 1 ELSE 0 END,
        CASE WHEN p_result = 'ホームラン' THEN 1 ELSE 0 END,
        v_rbis,
        CASE WHEN p_result = '三振' THEN 1 ELSE 0 END,
        ARRAY[
            CASE
                WHEN p_direction IS NULL THEN p_result
                ELSE p_result || '（' || p_direction || '）'
            END
        ]
    )
    ON CONFLICT (game_id, team, player_name) DO UPDATE SET
        at_bats = public.batter_records.at_bats + EXCLUDED.at_bats,
        hits = public.batter_records.hits + EXCLUDED.hits,
        singles = public.batter_records.singles + EXCLUDED.singles,
        doubles = public.batter_records.doubles + EXCLUDED.doubles,
        triples = public.batter_records.triples + EXCLUDED.triples,
        home_runs = public.batter_records.home_runs + EXCLUDED.home_runs,
        rbis = public.batter_records.rbis + EXCLUDED.rbis,
        strikeouts = public.batter_records.strikeouts + EXCLUDED.strikeouts,
        plate_appearances = public.batter_records.plate_appearances || EXCLUDED.plate_appearances
    RETURNING * INTO v_record;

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

    IF p_runs > 0 OR v_hits > 0 THEN
        INSERT INTO public.game_scores (game_id, inning, team, score, hits)
        VALUES (p_game_id, v_inning, p_team, p_runs, v_hits)
        ON CONFLICT (game_id, inning, team) DO UPDATE SET
            score = public.game_scores.score + EXCLUDED.score,
            hits = public.game_scores.hits + EXCLUDED.hits
        RETURNING * INTO v_score;

        UPDATE public.games
        SET home_score = (
                SELECT COALESCE(sum(score), 0)
                FROM public.game_scores
                WHERE game_id = p_game_id AND team = 'home'
            ),
            away_score = (
                SELECT COALESCE(sum(score), 0)
                FROM public.game_scores
                WHERE game_id = p_game_id AND team = 'away'
            )
        WHERE id = p_game_id;
        IF NOT FOUND THEN
            RAISE EXCEPTION '試合の得点を更新する権限がありません';
        END IF;
    END IF;

    IF p_result = 'エラー' THEN
        v_defense_team := CASE WHEN p_team = 'home' THEN 'away' ELSE 'home' END;
        INSERT INTO public.game_scores (game_id, inning, team, errors)
        VALUES (p_game_id, v_inning, v_defense_team, 1)
        ON CONFLICT (game_id, inning, team) DO UPDATE SET
            errors = public.game_scores.errors + 1
        RETURNING * INTO v_error_score;
    END IF;

    RETURN jsonb_build_object(
        'record', to_jsonb(v_record),
        'count', to_jsonb(v_count),
        'score', CASE WHEN v_score.id IS NULL THEN NULL ELSE to_jsonb(v_score) END,
        'error_score',
        CASE WHEN v_error_score.id IS NULL THEN NULL ELSE to_jsonb(v_error_score) END
    );
END;
$$;

REVOKE ALL ON FUNCTION public.record_batter_appearance(bigint, text, text, text, integer, jsonb, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.record_batter_appearance(bigint, text, text, text, integer, jsonb, text) TO authenticated;

CREATE FUNCTION public.record_sacrifice_bunt_with_pitch(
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

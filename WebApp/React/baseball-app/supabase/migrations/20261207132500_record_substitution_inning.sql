ALTER TABLE public.game_lineup_changes
    ADD COLUMN IF NOT EXISTS inning integer CHECK (inning > 0);

CREATE OR REPLACE FUNCTION public.substitute_bench_player(
    p_game_id bigint,
    p_team text,
    p_bench_lineup_id bigint,
    p_starter_lineup_id bigint
)
RETURNS jsonb
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
    v_game public.games%ROWTYPE;
    v_bench public.game_lineups%ROWTYPE;
    v_starter public.game_lineups%ROWTYPE;
    v_temp_order integer;
    v_inning integer;
    v_inning_top boolean;
BEGIN
    IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'ログインが必要です。';
    END IF;
    IF p_team IS NULL OR p_team NOT IN ('home', 'away') THEN
        RAISE EXCEPTION 'チームを確認できません。';
    END IF;

    SELECT * INTO v_game
    FROM public.games
    WHERE id = p_game_id
    FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION '試合が見つからないか、更新する権限がありません。';
    END IF;
    IF v_game.status IN ('completed', 'cancelled') THEN
        RAISE EXCEPTION '終了または中止した試合では交代できません。';
    END IF;

    SELECT * INTO v_bench
    FROM public.game_lineups
    WHERE id = p_bench_lineup_id
      AND game_id = p_game_id
      AND team = p_team
      AND batting_order > 9
      AND NOT is_active
    FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION '選択したベンチ選手が見つかりません。画面を開き直してください。';
    END IF;

    SELECT * INTO v_starter
    FROM public.game_lineups
    WHERE id = p_starter_lineup_id
      AND game_id = p_game_id
      AND team = p_team
      AND batting_order BETWEEN 1 AND 9
      AND is_active
    FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION '選択したスタメンが見つかりません。画面を開き直してください。';
    END IF;

    SELECT candidate INTO v_temp_order
    FROM generate_series(
        10,
        10 + (
            SELECT count(*)::integer
            FROM public.game_lineups
            WHERE game_id = p_game_id AND team = p_team
        )
    ) AS candidate
    WHERE NOT EXISTS (
        SELECT 1
        FROM public.game_lineups
        WHERE game_id = p_game_id
          AND team = p_team
          AND batting_order = candidate
    )
    ORDER BY candidate
    LIMIT 1;
    IF v_temp_order IS NULL THEN
        RAISE EXCEPTION '交代先を確保できません。画面を開き直してください。';
    END IF;

    SELECT inning, is_top_inning
    INTO v_inning, v_inning_top
    FROM public.current_count
    WHERE id = 1 AND game_id = p_game_id;
    IF v_inning IS NULL OR v_inning_top IS NULL THEN
        RAISE EXCEPTION 'イニング情報を確認できないため交代できません。';
    END IF;

    UPDATE public.game_lineups
    SET batting_order = v_temp_order
    WHERE id = v_starter.id;

    UPDATE public.game_lineups
    SET batting_order = v_starter.batting_order,
        position = v_starter.position,
        is_active = true
    WHERE id = v_bench.id;

    UPDATE public.game_lineups
    SET batting_order = v_bench.batting_order,
        is_active = false
    WHERE id = v_starter.id;

    INSERT INTO public.game_lineup_changes (
        game_id,
        lineup_id,
        change_type,
        inning,
        inning_top,
        previous_position,
        new_position,
        substitute_player_name,
        changed_by
    )
    VALUES
        (
            p_game_id,
            v_starter.id,
            'substitute_out',
            v_inning,
            v_inning_top,
            v_starter.position,
            NULL,
            v_bench.player_name,
            auth.uid()
        ),
        (
            p_game_id,
            v_bench.id,
            'substitute_in',
            v_inning,
            v_inning_top,
            v_bench.position,
            v_starter.position,
            v_starter.player_name,
            auth.uid()
        );

    RETURN jsonb_build_object(
        'lineups', COALESCE((
            SELECT jsonb_agg(to_jsonb(l) ORDER BY l.batting_order)
            FROM public.game_lineups AS l
            WHERE l.game_id = p_game_id AND l.team = p_team
        ), '[]'::jsonb),
        'changes', COALESCE((
            SELECT jsonb_agg(to_jsonb(c) ORDER BY c.changed_at DESC, c.id DESC)
            FROM public.game_lineup_changes AS c
            WHERE c.game_id = p_game_id
        ), '[]'::jsonb)
    );
END;
$$;

REVOKE ALL ON FUNCTION public.substitute_bench_player(bigint, text, bigint, bigint) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.substitute_bench_player(bigint, text, bigint, bigint) TO authenticated;

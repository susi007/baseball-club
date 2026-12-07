CREATE OR REPLACE FUNCTION public.swap_starter_positions(
    p_game_id bigint,
    p_team text,
    p_first_lineup_id bigint,
    p_second_lineup_id bigint
)
RETURNS jsonb
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
    v_game public.games%ROWTYPE;
    v_first public.game_lineups%ROWTYPE;
    v_second public.game_lineups%ROWTYPE;
    v_inning integer;
    v_inning_top boolean;
BEGIN
    IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'ログインが必要です。';
    END IF;
    IF p_team IS NULL OR p_team NOT IN ('home', 'away') THEN
        RAISE EXCEPTION 'チームを確認できません。';
    END IF;
    IF p_first_lineup_id = p_second_lineup_id THEN
        RAISE EXCEPTION '異なるスタメン選手を選択してください。';
    END IF;

    SELECT * INTO v_game
    FROM public.games
    WHERE id = p_game_id
    FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION '試合が見つからないか、更新する権限がありません。';
    END IF;
    IF v_game.status IN ('completed', 'cancelled') THEN
        RAISE EXCEPTION '終了または中止した試合ではポジションを変更できません。';
    END IF;

    SELECT * INTO v_first
    FROM public.game_lineups
    WHERE id = p_first_lineup_id
      AND game_id = p_game_id
      AND team = p_team
      AND batting_order BETWEEN 1 AND 9
      AND is_active
    FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION '選択したスタメン選手が見つかりません。画面を開き直してください。';
    END IF;

    SELECT * INTO v_second
    FROM public.game_lineups
    WHERE id = p_second_lineup_id
      AND game_id = p_game_id
      AND team = p_team
      AND batting_order BETWEEN 1 AND 9
      AND is_active
    FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION '選択したスタメン選手が見つかりません。画面を開き直してください。';
    END IF;
    IF v_first.position = v_second.position THEN
        RAISE EXCEPTION '選択した選手は同じポジションです。';
    END IF;

    SELECT inning, is_top_inning
    INTO v_inning, v_inning_top
    FROM public.current_count
    WHERE id = 1 AND game_id = p_game_id;
    IF NOT FOUND OR v_inning IS NULL OR v_inning_top IS NULL THEN
        v_inning := 1;
        v_inning_top := true;
    END IF;

    UPDATE public.game_lineups
    SET position = v_second.position
    WHERE id = v_first.id;

    UPDATE public.game_lineups
    SET position = v_first.position
    WHERE id = v_second.id;

    INSERT INTO public.game_lineup_changes (
        game_id,
        lineup_id,
        change_type,
        inning,
        inning_top,
        previous_position,
        new_position,
        changed_by
    )
    VALUES
        (
            p_game_id,
            v_first.id,
            'position_change',
            v_inning,
            v_inning_top,
            v_first.position,
            v_second.position,
            auth.uid()
        ),
        (
            p_game_id,
            v_second.id,
            'position_change',
            v_inning,
            v_inning_top,
            v_second.position,
            v_first.position,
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

REVOKE ALL ON FUNCTION public.swap_starter_positions(bigint, text, bigint, bigint) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.swap_starter_positions(bigint, text, bigint, bigint) TO authenticated;

ALTER TABLE public.games
    ADD COLUMN play_started boolean NOT NULL DEFAULT true;

ALTER TABLE public.games ALTER COLUMN play_started SET DEFAULT false;

CREATE FUNCTION public.mark_game_play_started()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    UPDATE public.games
    SET play_started = true
    WHERE id = NEW.game_id AND NOT play_started;
    RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.mark_game_play_started() FROM PUBLIC;

CREATE FUNCTION public.prevent_game_play_started_reset()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
    IF OLD.play_started AND NOT NEW.play_started THEN
        RAISE EXCEPTION '試合の開始状態は取り消せません。';
    END IF;
    RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.prevent_game_play_started_reset() FROM PUBLIC;
CREATE TRIGGER prevent_game_started_reset
    BEFORE UPDATE OF play_started ON public.games
    FOR EACH ROW EXECUTE FUNCTION public.prevent_game_play_started_reset();

CREATE TRIGGER mark_game_started_on_count
    BEFORE INSERT OR UPDATE ON public.current_count
    FOR EACH ROW EXECUTE FUNCTION public.mark_game_play_started();
CREATE TRIGGER mark_game_started_on_batter_record
    BEFORE INSERT OR UPDATE ON public.batter_records
    FOR EACH ROW EXECUTE FUNCTION public.mark_game_play_started();
CREATE TRIGGER mark_game_started_on_score
    BEFORE INSERT OR UPDATE ON public.game_scores
    FOR EACH ROW EXECUTE FUNCTION public.mark_game_play_started();
CREATE TRIGGER mark_game_started_on_pitcher_statistics
    BEFORE INSERT OR UPDATE ON public.pitcher_statistics
    FOR EACH ROW EXECUTE FUNCTION public.mark_game_play_started();
CREATE TRIGGER mark_game_started_on_runner_action
    BEFORE INSERT OR UPDATE ON public.runner_actions
    FOR EACH ROW EXECUTE FUNCTION public.mark_game_play_started();

CREATE FUNCTION public.swap_batting_order(
    p_game_id bigint,
    p_expected_home_team text,
    p_expected_away_team text
)
RETURNS jsonb
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
    v_game public.games%ROWTYPE;
    v_lineup public.game_lineups%ROWTYPE;
    v_opponent_id bigint;
    v_free_order integer;
    v_original_away_ids bigint[];
BEGIN
    IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'ログインが必要です。';
    END IF;

    SELECT * INTO v_game FROM public.games WHERE id = p_game_id FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION '試合が見つからないか、更新する権限がありません。';
    END IF;
    IF v_game.home_team IS DISTINCT FROM p_expected_home_team
       OR v_game.away_team IS DISTINCT FROM p_expected_away_team THEN
        RAISE EXCEPTION 'チーム情報が変更されました。画面を開き直してください。';
    END IF;
    IF v_game.play_started OR v_game.status <> 'planning' THEN
        RAISE EXCEPTION '試合開始後または開始状態を確認できない試合は入れ替えできません。';
    END IF;

    UPDATE public.games
    SET home_team = v_game.away_team, away_team = v_game.home_team
    WHERE id = p_game_id
    RETURNING * INTO v_game;
    IF NOT FOUND THEN
        RAISE EXCEPTION '試合を更新する権限がありません。';
    END IF;

    SELECT COALESCE(array_agg(id), ARRAY[]::bigint[]) INTO v_original_away_ids
    FROM public.game_lineups
    WHERE game_id = p_game_id AND team = 'away';

    FOR v_lineup IN
        SELECT * FROM public.game_lineups
        WHERE game_id = p_game_id AND team = 'home'
        ORDER BY batting_order
    LOOP
        SELECT id INTO v_opponent_id
        FROM public.game_lineups
        WHERE game_id = p_game_id AND team = 'away'
          AND batting_order = v_lineup.batting_order;

        IF FOUND THEN
            SELECT candidate INTO v_free_order
            FROM generate_series(
                1,
                (SELECT count(*)::integer + 1
                 FROM public.game_lineups
                 WHERE game_id = p_game_id AND team = 'home')
            ) AS candidate
            WHERE NOT EXISTS (
                SELECT 1 FROM public.game_lineups
                WHERE game_id = p_game_id AND team = 'home'
                  AND batting_order = candidate
            )
            ORDER BY candidate
            LIMIT 1;

            UPDATE public.game_lineups SET batting_order = v_free_order
            WHERE id = v_lineup.id;
            UPDATE public.game_lineups SET team = 'home'
            WHERE id = v_opponent_id;
            UPDATE public.game_lineups
            SET team = 'away', batting_order = v_lineup.batting_order
            WHERE id = v_lineup.id;
        ELSE
            UPDATE public.game_lineups SET team = 'away'
            WHERE id = v_lineup.id;
        END IF;
    END LOOP;

    UPDATE public.game_lineups SET team = 'home'
    WHERE game_id = p_game_id AND team = 'away'
      AND id = ANY (v_original_away_ids);

    RETURN jsonb_build_object(
        'game', to_jsonb(v_game),
        'lineups', COALESCE((
            SELECT jsonb_agg(to_jsonb(l) ORDER BY l.batting_order)
            FROM public.game_lineups AS l WHERE l.game_id = p_game_id
        ), '[]'::jsonb)
    );
END;
$$;

REVOKE ALL ON FUNCTION public.swap_batting_order(bigint, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.swap_batting_order(bigint, text, text) TO authenticated;

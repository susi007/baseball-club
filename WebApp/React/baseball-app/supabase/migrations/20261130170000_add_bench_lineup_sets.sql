ALTER TABLE public.lineup_set_players
    DROP CONSTRAINT lineup_set_players_batting_order_check;

ALTER TABLE public.lineup_set_players
    ADD CONSTRAINT lineup_set_players_batting_order_check CHECK (batting_order > 0);

CREATE FUNCTION public.save_named_lineup_with_bench(
    p_game_id bigint,
    p_team text,
    p_name text,
    p_rows jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
    v_set_id bigint;
BEGIN
    IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'Authentication required';
    END IF;
    IF p_team IS NULL OR p_team NOT IN ('home', 'away') THEN
        RAISE EXCEPTION 'Invalid team';
    END IF;
    IF p_name IS NULL OR btrim(p_name) = '' THEN
        RAISE EXCEPTION 'A set name is required';
    END IF;
    IF jsonb_typeof(p_rows) IS DISTINCT FROM 'array' THEN
        RAISE EXCEPTION 'Lineup rows must be an array';
    END IF;
    IF NOT EXISTS (
        SELECT 1 FROM jsonb_to_recordset(p_rows) AS r(batting_order integer)
        WHERE r.batting_order BETWEEN 1 AND 9
    ) THEN
        RAISE EXCEPTION 'At least one player in batting orders 1 to 9 is required';
    END IF;

    INSERT INTO public.lineup_sets (name, created_by)
    VALUES (btrim(p_name), auth.uid())
    RETURNING id INTO v_set_id;

    INSERT INTO public.lineup_set_players (set_id, batting_order, player_name, position)
    SELECT v_set_id, r.batting_order, btrim(r.player_name), btrim(r.position)
    FROM jsonb_to_recordset(p_rows)
        AS r(batting_order integer, player_name text, position text);

    INSERT INTO public.game_lineups (game_id, team, batting_order, player_name, position, is_active, memo)
    SELECT p_game_id, p_team, r.batting_order, btrim(r.player_name), btrim(r.position),
           r.is_active, COALESCE(r.memo, '')
    FROM jsonb_to_recordset(p_rows)
        AS r(batting_order integer, player_name text, position text, is_active boolean, memo text)
    ON CONFLICT (game_id, team, batting_order) DO UPDATE
    SET player_name = EXCLUDED.player_name,
        position = EXCLUDED.position,
        is_active = EXCLUDED.is_active,
        memo = CASE
            WHEN EXISTS (
                SELECT 1 FROM jsonb_array_elements(p_rows) AS item(row_data)
                WHERE (item.row_data->>'batting_order')::integer = EXCLUDED.batting_order
                  AND item.row_data ? 'memo'
            ) THEN EXCLUDED.memo
            WHEN public.game_lineups.player_name = EXCLUDED.player_name THEN public.game_lineups.memo
            ELSE ''
        END;

    RETURN jsonb_build_object(
        'set_id', v_set_id,
        'lineups', COALESCE((
            SELECT jsonb_agg(to_jsonb(l) ORDER BY l.batting_order)
            FROM public.game_lineups AS l
            WHERE l.game_id = p_game_id AND l.team = p_team
        ), '[]'::jsonb)
    );
END;
$$;

CREATE FUNCTION public.apply_lineup_set_with_bench(
    p_game_id bigint,
    p_team text,
    p_set_id bigint
)
RETURNS jsonb
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
    IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'Authentication required';
    END IF;
    IF p_team IS NULL OR p_team NOT IN ('home', 'away') THEN
        RAISE EXCEPTION 'Invalid team';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.lineup_sets WHERE id = p_set_id) THEN
        RAISE EXCEPTION 'Lineup set not found';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.lineup_set_players WHERE set_id = p_set_id) THEN
        RAISE EXCEPTION 'Lineup set has no players';
    END IF;

    DELETE FROM public.game_lineups AS l
    WHERE l.game_id = p_game_id
      AND l.team = p_team
      AND NOT EXISTS (
          SELECT 1 FROM public.lineup_set_players AS s
          WHERE s.set_id = p_set_id AND s.batting_order = l.batting_order
      );

    INSERT INTO public.game_lineups (game_id, team, batting_order, player_name, position, is_active)
    SELECT p_game_id, p_team, s.batting_order, s.player_name, s.position, s.batting_order <= 9
    FROM public.lineup_set_players AS s
    WHERE s.set_id = p_set_id
    ON CONFLICT (game_id, team, batting_order) DO UPDATE
    SET memo = CASE
            WHEN public.game_lineups.player_name = EXCLUDED.player_name THEN public.game_lineups.memo
            ELSE ''
        END,
        player_name = EXCLUDED.player_name,
        position = EXCLUDED.position,
        is_active = EXCLUDED.is_active;

    RETURN jsonb_build_object(
        'lineups', COALESCE((
            SELECT jsonb_agg(to_jsonb(l) ORDER BY l.batting_order)
            FROM public.game_lineups AS l
            WHERE l.game_id = p_game_id AND l.team = p_team
        ), '[]'::jsonb),
        'changes', COALESCE((
            SELECT jsonb_agg(to_jsonb(c) ORDER BY c.changed_at DESC)
            FROM public.game_lineup_changes AS c
            WHERE c.game_id = p_game_id
        ), '[]'::jsonb)
    );
END;
$$;

REVOKE ALL ON FUNCTION public.save_named_lineup_with_bench(bigint, text, text, jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.apply_lineup_set_with_bench(bigint, text, bigint) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.save_named_lineup_with_bench(bigint, text, text, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.apply_lineup_set_with_bench(bigint, text, bigint) TO authenticated;

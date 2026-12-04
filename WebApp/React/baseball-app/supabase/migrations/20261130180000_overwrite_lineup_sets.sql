ALTER TABLE public.lineup_sets
    ADD COLUMN revision integer NOT NULL DEFAULT 1 CHECK (revision > 0);

CREATE FUNCTION public.replace_shared_lineup_set(
    p_set_id bigint,
    p_name text,
    p_expected_revision integer,
    p_rows jsonb
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_set public.lineup_sets%ROWTYPE;
    v_revision integer;
BEGIN
    IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'Authentication required';
    END IF;
    IF p_name IS NULL OR btrim(p_name) = ''
       OR jsonb_typeof(p_rows) IS DISTINCT FROM 'array' THEN
        RAISE EXCEPTION 'Invalid lineup';
    END IF;
    IF NOT EXISTS (
        SELECT 1 FROM jsonb_to_recordset(p_rows) AS r(batting_order integer)
        WHERE r.batting_order BETWEEN 1 AND 9
    ) THEN
        RAISE EXCEPTION 'At least one player in batting orders 1 to 9 is required';
    END IF;

    SELECT * INTO v_set
    FROM public.lineup_sets WHERE id = p_set_id FOR UPDATE;
    IF NOT FOUND OR v_set.name IS DISTINCT FROM btrim(p_name)
       OR v_set.revision IS DISTINCT FROM p_expected_revision THEN
        RAISE EXCEPTION '共有オーダーが変更されました。画面を開き直してください。';
    END IF;

    DELETE FROM public.lineup_set_players WHERE set_id = p_set_id;
    INSERT INTO public.lineup_set_players (set_id, batting_order, player_name, position)
    SELECT p_set_id, r.batting_order, btrim(r.player_name), btrim(r.position)
    FROM jsonb_to_recordset(p_rows)
        AS r(batting_order integer, player_name text, position text);

    UPDATE public.lineup_sets SET revision = revision + 1
    WHERE id = p_set_id RETURNING revision INTO v_revision;
    RETURN v_revision;
END;
$$;

CREATE FUNCTION public.save_named_lineup_with_overwrite(
    p_game_id bigint,
    p_team text,
    p_name text,
    p_rows jsonb,
    p_expected_set_id bigint,
    p_expected_revision integer
)
RETURNS jsonb
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
    v_result jsonb;
    v_revision integer;
BEGIN
    IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'Authentication required';
    END IF;
    IF p_team IS NULL OR p_team NOT IN ('home', 'away') THEN
        RAISE EXCEPTION 'Invalid team';
    END IF;
    IF p_expected_set_id IS NULL AND p_expected_revision IS NULL THEN
        v_result := public.save_named_lineup_with_bench(p_game_id, p_team, p_name, p_rows);
        RETURN v_result || jsonb_build_object('set_revision', 1);
    END IF;
    IF p_expected_set_id IS NULL OR p_expected_revision IS NULL THEN
        RAISE EXCEPTION 'Invalid expected lineup version';
    END IF;

    v_revision := public.replace_shared_lineup_set(
        p_expected_set_id, p_name, p_expected_revision, p_rows
    );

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
        'set_id', p_expected_set_id,
        'set_revision', v_revision,
        'lineups', COALESCE((
            SELECT jsonb_agg(to_jsonb(l) ORDER BY l.batting_order)
            FROM public.game_lineups AS l
            WHERE l.game_id = p_game_id AND l.team = p_team
        ), '[]'::jsonb)
    );
END;
$$;

CREATE FUNCTION public.lock_shared_lineup_set(p_set_id bigint)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'Authentication required';
    END IF;
    PERFORM 1 FROM public.lineup_sets WHERE id = p_set_id FOR SHARE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Lineup set not found';
    END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.apply_lineup_set_with_bench(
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
    PERFORM public.lock_shared_lineup_set(p_set_id);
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

REVOKE ALL ON FUNCTION public.replace_shared_lineup_set(bigint, text, integer, jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.save_named_lineup_with_overwrite(bigint, text, text, jsonb, bigint, integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.lock_shared_lineup_set(bigint) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.replace_shared_lineup_set(bigint, text, integer, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.save_named_lineup_with_overwrite(bigint, text, text, jsonb, bigint, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.lock_shared_lineup_set(bigint) TO authenticated;

DROP POLICY IF EXISTS current_count_insert_authenticated ON public.current_count;
CREATE POLICY current_count_insert_authenticated ON public.current_count
    FOR INSERT TO authenticated
    WITH CHECK (auth.uid() IS NOT NULL);

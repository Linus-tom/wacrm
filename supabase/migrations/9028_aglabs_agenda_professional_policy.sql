-- NULL means not configured; never assume the professional's hours.
ALTER TABLE public.aglabs_agenda_professionals
  ADD COLUMN scheduling_policy jsonb,
  ADD CONSTRAINT aglabs_agenda_policy_document CHECK (
    scheduling_policy IS NULL OR (
      jsonb_typeof(scheduling_policy) = 'object'
      AND pg_column_size(scheduling_policy) <= 8192
    )
  );
GRANT UPDATE (scheduling_policy) ON public.aglabs_agenda_professionals TO service_role;

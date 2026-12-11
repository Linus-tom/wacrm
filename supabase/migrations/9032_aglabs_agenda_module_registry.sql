-- AG LABS: the Agenda joins the single module registry (9022). A company
-- with the Agenda in use (an active professional or an attendant with the
-- module) keeps it as a grant; the attendant's own list goes away, so the
-- agent always gets the tools of the modules its company has.
INSERT INTO public.aglabs_account_modules (account_id, module_key)
SELECT account_id, 'agenda'
FROM (
  SELECT account_id FROM public.aglabs_attendants WHERE 'agenda' = ANY (modules)
  UNION
  SELECT account_id FROM public.aglabs_agenda_professionals WHERE active
) AS in_use
ON CONFLICT DO NOTHING;

ALTER TABLE public.aglabs_attendants DROP COLUMN modules;

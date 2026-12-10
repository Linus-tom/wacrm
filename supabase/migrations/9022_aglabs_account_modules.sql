-- AG LABS: the single registry of modules a company has (Agenda, Pedidos…).
-- A row is an internal grant made by AG LABS, not a preference or a plan
-- name: customers (even owners) can see their grants but never change them.
-- No company is backfilled; a new signup gets no modules.
CREATE TABLE public.aglabs_account_modules (
  account_id uuid NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  module_key text NOT NULL CHECK (module_key IN ('agenda', 'orders')),
  enabled_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (account_id, module_key)
);

COMMENT ON TABLE public.aglabs_account_modules IS
  'AG LABS: modules granted to a company (docs/aglabs/MODULOS.md). Written only by AG LABS operations.';

ALTER TABLE public.aglabs_account_modules ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.aglabs_account_modules FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON TABLE public.aglabs_account_modules TO authenticated;
GRANT SELECT, INSERT, DELETE ON TABLE public.aglabs_account_modules TO service_role;

CREATE POLICY account_modules_select ON public.aglabs_account_modules
  FOR SELECT TO authenticated
  USING ((SELECT public.is_account_member(account_id, 'agent')));

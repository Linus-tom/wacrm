-- Pedidos nativo (9038): references per company, optimistic edits, origins
-- kept apart and writes only by the server. Synthetic data only.
BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SELECT plan(22);

INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES
  ('81000000-0000-4000-8000-000000000001', 'native-a@example.invalid', '{}'),
  ('81000000-0000-4000-8000-000000000002', 'native-b@example.invalid', '{}'),
  ('81000000-0000-4000-8000-000000000003', 'native-c@example.invalid', '{}');
SELECT set_config('test.na', account_id::text, true) FROM public.profiles WHERE user_id = '81000000-0000-4000-8000-000000000001';
SELECT set_config('test.nb', account_id::text, true) FROM public.profiles WHERE user_id = '81000000-0000-4000-8000-000000000002';
SELECT set_config('test.nc', account_id::text, true) FROM public.profiles WHERE user_id = '81000000-0000-4000-8000-000000000003';
INSERT INTO public.aglabs_account_modules(account_id, module_key) VALUES
  (current_setting('test.na')::uuid, 'orders'), (current_setting('test.nb')::uuid, 'orders');
INSERT INTO public.contacts(id, account_id, user_id, phone, name) VALUES
  ('82000000-0000-4000-8000-000000000001', current_setting('test.na')::uuid,
   '81000000-0000-4000-8000-000000000001', '15551118001', 'Native A'),
  ('82000000-0000-4000-8000-000000000002', current_setting('test.nb')::uuid,
   '81000000-0000-4000-8000-000000000002', '15551118002', 'Native B');
INSERT INTO public.conversations(id, account_id, user_id, contact_id) VALUES
  ('83000000-0000-4000-8000-000000000001', current_setting('test.na')::uuid,
   '81000000-0000-4000-8000-000000000001', '82000000-0000-4000-8000-000000000001'),
  ('83000000-0000-4000-8000-000000000002', current_setting('test.nb')::uuid,
   '81000000-0000-4000-8000-000000000002', '82000000-0000-4000-8000-000000000002');

CREATE FUNCTION pg_temp.new_order(acc text, conv uuid DEFAULT NULL, stage text DEFAULT 'recebido')
RETURNS text LANGUAGE sql SECURITY INVOKER AS $$
  SELECT reference FROM public.aglabs_order_create(current_setting(acc)::uuid, conv, NULL, 'Cliente', '2 buquês',
    'delivery', 4590, stage, true);
$$;

-- Only the server writes.
SET LOCAL ROLE authenticated;
SELECT throws_ok($$SELECT pg_temp.new_order('test.na')$$, '42501', NULL, 'a session cannot create orders directly');
RESET ROLE;

SET LOCAL ROLE service_role;
SELECT is(pg_temp.new_order('test.na', '83000000-0000-4000-8000-000000000001'), 'P-0001', 'first native order is P-0001');
SELECT is(pg_temp.new_order('test.na'), 'P-0002', 'references follow per company');
SELECT is(pg_temp.new_order('test.nb'), 'P-0001', 'another company starts its own numbering');
SELECT throws_ok($$SELECT pg_temp.new_order('test.nc')$$, '42501', NULL, 'no orders without the module');
SELECT throws_ok($$SELECT pg_temp.new_order('test.na', '83000000-0000-4000-8000-000000000002')$$, '23503', NULL,
  'cannot link a conversation of another company');
SELECT throws_ok($$SELECT pg_temp.new_order('test.na', NULL, 'concluido')$$, '22023', NULL, 'a new order starts open');
SELECT is((SELECT origin || '/' || currency || '/' || source_revision FROM public.aglabs_order_snapshots
  WHERE account_id = current_setting('test.na')::uuid AND reference = 'P-0001'), 'crm/BRL/1', 'native order is crm, BRL, revision 1');

SELECT is((SELECT contact_id FROM public.aglabs_order_snapshots
  WHERE account_id = current_setting('test.na')::uuid AND reference = 'P-0001'),
  '82000000-0000-4000-8000-000000000001'::uuid, 'the conversation names the customer');
SELECT throws_ok($$SELECT public.aglabs_order_create(current_setting('test.na')::uuid,
  '83000000-0000-4000-8000-000000000001', '82000000-0000-4000-8000-000000000002', NULL, 'x', NULL, NULL, 'recebido', false)$$,
  '23503', NULL, 'a contact that is not the conversation''s is refused');
SELECT throws_ok($$SELECT public.aglabs_order_create(current_setting('test.na')::uuid,
  NULL, '82000000-0000-4000-8000-000000000002', NULL, 'x', NULL, NULL, 'recebido', false)$$,
  '23503', NULL, 'cannot attach a contact of another company');
SELECT set_config('test.order', id::text, true) FROM public.aglabs_order_snapshots
WHERE account_id = current_setting('test.na')::uuid AND reference = 'P-0001';
SELECT is(public.aglabs_order_update(current_setting('test.na')::uuid, current_setting('test.order')::uuid, 1,
  'concluido', 'Cliente', '2 buquês', 'pickup', NULL), 'updated', 'team moves the order');
SELECT ok((SELECT finalized_at IS NOT NULL AND currency IS NULL AND source_revision = 2 FROM public.aglabs_order_snapshots
  WHERE id = current_setting('test.order')::uuid), 'terminal stage sets finalization, cleared amount clears currency');
SELECT is(public.aglabs_order_update(current_setting('test.na')::uuid, current_setting('test.order')::uuid, 1,
  'cancelado', 'Cliente', '2 buquês', NULL, NULL), 'stale', 'an old revision cannot overwrite');
SELECT is(public.aglabs_order_update(current_setting('test.nb')::uuid, current_setting('test.order')::uuid, 2,
  'cancelado', 'Cliente', '2 buquês', NULL, NULL), 'not_found', 'another company cannot edit it');
SELECT is(public.aglabs_order_update(current_setting('test.na')::uuid, current_setting('test.order')::uuid, 2,
  'pronto', 'Cliente', '2 buquês', NULL, NULL), 'updated', 'reopening is allowed');
SELECT is((SELECT finalized_at FROM public.aglabs_order_snapshots WHERE id = current_setting('test.order')::uuid),
  NULL, 'reopened order leaves the history');

-- Origins do not mix.
SELECT is(public.aglabs_apply_order_snapshot(current_setting('test.na')::uuid, 'P-0001', 99, NULL, 'cancelado',
  NULL, NULL, NULL, NULL, NULL, false, now() - interval '1 hour', now(), now()), false,
  'the external projection does not overwrite a native order');
SELECT ok(public.aglabs_apply_order_snapshot(current_setting('test.na')::uuid, 'EXT-01', 1, NULL, 'recebido',
  NULL, NULL, NULL, NULL, NULL, false, now() - interval '1 hour', now()), 'external orders still import');
SELECT set_config('test.ext', id::text, true) FROM public.aglabs_order_snapshots
WHERE account_id = current_setting('test.na')::uuid AND reference = 'EXT-01';
SELECT is(public.aglabs_order_update(current_setting('test.na')::uuid, current_setting('test.ext')::uuid, 1,
  'confirmado', NULL, 'x', NULL, NULL), 'external', 'imported orders are read-only in the CRM');

-- New-order notice type.
SELECT lives_ok($$INSERT INTO public.notifications(account_id, user_id, type, title)
  VALUES (current_setting('test.na')::uuid, '81000000-0000-4000-8000-000000000001', 'order_created', 'Novo pedido')$$,
  'order_created notices are accepted');
RESET ROLE;

SELECT is((SELECT count(*) FROM public.aglabs_order_counters WHERE account_id = current_setting('test.nc')::uuid),
  0::bigint, 'a company without the module gets no counter');

SELECT * FROM finish();
ROLLBACK;

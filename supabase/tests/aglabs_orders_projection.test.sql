-- Real schema, RLS, conditional upserts and notification transaction. Synthetic data only.
BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SELECT plan(44);

INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES
  ('71000000-0000-4000-8000-000000000001', 'order-a@example.invalid', '{}'),
  ('71000000-0000-4000-8000-000000000002', 'order-b@example.invalid', '{}'),
  ('71000000-0000-4000-8000-000000000003', 'order-viewer@example.invalid', '{}'),
  ('71000000-0000-4000-8000-000000000004', 'order-c@example.invalid', '{}');
SELECT set_config('test.order_account_a', account_id::text, true) FROM public.profiles WHERE user_id = '71000000-0000-4000-8000-000000000001';
SELECT set_config('test.order_account_b', account_id::text, true) FROM public.profiles WHERE user_id = '71000000-0000-4000-8000-000000000002';
SELECT set_config('test.order_account_c', account_id::text, true) FROM public.profiles WHERE user_id = '71000000-0000-4000-8000-000000000004';
UPDATE public.profiles SET account_id = current_setting('test.order_account_a')::uuid, account_role = 'viewer'
WHERE user_id = '71000000-0000-4000-8000-000000000003';
INSERT INTO public.aglabs_account_modules(account_id, module_key) VALUES
  (current_setting('test.order_account_a')::uuid, 'orders'), (current_setting('test.order_account_b')::uuid, 'orders');
INSERT INTO public.contacts(id, account_id, user_id, phone, name) VALUES
  ('72000000-0000-4000-8000-000000000001', current_setting('test.order_account_a')::uuid,
   '71000000-0000-4000-8000-000000000001', '15551117001', 'Test A'),
  ('72000000-0000-4000-8000-000000000002', current_setting('test.order_account_b')::uuid,
   '71000000-0000-4000-8000-000000000002', '15551117002', 'Test B');
INSERT INTO public.conversations(id, account_id, user_id, contact_id) VALUES
  ('73000000-0000-4000-8000-000000000001', current_setting('test.order_account_a')::uuid,
   '71000000-0000-4000-8000-000000000001', '72000000-0000-4000-8000-000000000001'),
  ('73000000-0000-4000-8000-000000000002', current_setting('test.order_account_b')::uuid,
   '71000000-0000-4000-8000-000000000002', '72000000-0000-4000-8000-000000000002');

CREATE FUNCTION pg_temp.snap(a text, r text, rev bigint, stage text, c uuid DEFAULT NULL, cents integer DEFAULT 1250)
RETURNS boolean LANGUAGE sql SECURITY INVOKER AS $$
  SELECT public.aglabs_apply_order_snapshot(current_setting(a)::uuid, r, rev, c,
    stage, 'Demo', 'Synthetic order', 'delivery', cents, 'BRL', false, now() - interval '1 hour', now(),
    CASE WHEN stage IN ('cancelado', 'concluido') THEN now() - interval '30 minutes' END);
$$;
CREATE FUNCTION pg_temp.handoff(rev bigint, req uuid, state text, recipient uuid DEFAULT NULL)
RETURNS boolean LANGUAGE sql SECURITY INVOKER AS $$
  SELECT public.aglabs_apply_order_handoff(current_setting('test.order_account_a')::uuid,
    '73000000-0000-4000-8000-000000000001', req, rev, state, now(), recipient);
$$;

SET LOCAL ROLE service_role;
SELECT ok(pg_temp.snap('test.order_account_a','DEMO-01',1,'recebido','73000000-0000-4000-8000-000000000001'), 'source inserts a linked order');
SELECT ok(pg_temp.snap('test.order_account_b','DEMO-01',1,'confirmado','73000000-0000-4000-8000-000000000002'), 'same reference is separate across tenants');
SELECT ok(pg_temp.snap('test.order_account_a','DEMO-01',3,'pronto','73000000-0000-4000-8000-000000000001'), 'a higher source revision wins');
SELECT is(pg_temp.snap('test.order_account_a','DEMO-01',2,'em_producao'), false, 'late revision ignored');
SELECT is(pg_temp.snap('test.order_account_a','DEMO-01',3,'cancelado'), false, 'same revision never rewrites even when payload differs');
SELECT is((SELECT status FROM public.aglabs_order_snapshots WHERE account_id = current_setting('test.order_account_a')::uuid), 'pronto', 'real status remains from the highest revision');
SELECT throws_ok($$SELECT pg_temp.snap('test.order_account_c','DEMO-03',1,'recebido')$$, '42501', NULL, 'cannot import into a disabled account');
SELECT throws_ok($$SELECT pg_temp.snap('test.order_account_a','DEMO-99',1,'recebido','73000000-0000-4000-8000-000000000002')$$, '23503', NULL, 'cannot link a foreign conversation');
SELECT throws_ok($$SELECT pg_temp.snap('test.order_account_a','DEMO-02',1,'made_up')$$, '23514', NULL, 'unknown order statuses rejected');
SELECT throws_ok($$SELECT pg_temp.snap('test.order_account_a','DEMO-02',1,'recebido',NULL,-1)$$, '23514', NULL, 'negative total rejected');
SELECT ok(pg_temp.snap('test.order_account_a','DEMO-HIST',1,'concluido'), 'terminal order includes a finalization timestamp');
SELECT is((SELECT finalized_at FROM public.aglabs_order_snapshots WHERE reference = 'DEMO-HIST'), now() - interval '30 minutes', 'history uses the source finalization rather than the update timestamp');
SELECT throws_ok($$SELECT public.aglabs_apply_order_snapshot(current_setting('test.order_account_a')::uuid,
  'DEMO-BAD', 1, NULL, 'cancelado', NULL, NULL, NULL, NULL, NULL, false, now(), now())$$,
  '23514', NULL, 'terminal order requires finalization timestamp');
SELECT throws_ok($$SELECT pg_temp.handoff(1,'74000000-0000-4000-8000-000000000001','called','71000000-0000-4000-8000-000000000002')$$, '42501', NULL, 'foreign recipient rejected');
SELECT is((SELECT count(*) FROM public.aglabs_order_handoffs), 0::bigint, 'invalid recipient rolls the sticker back');
SELECT ok(pg_temp.handoff(1,'74000000-0000-4000-8000-000000000001','called','71000000-0000-4000-8000-000000000001'), 'a handoff records and notifies');
SELECT is(pg_temp.handoff(1,'74000000-0000-4000-8000-000000000001','called','71000000-0000-4000-8000-000000000001'), false, 'same handoff event unchanged');
SELECT ok(pg_temp.handoff(2,'74000000-0000-4000-8000-000000000001','called','71000000-0000-4000-8000-000000000001'), 'new source revision for an already-open request accepted');
SELECT is((SELECT count(handoff_event_id) FROM public.notifications WHERE handoff_event_id = '74000000-0000-4000-8000-000000000001'), 1::bigint, 'a request creates exactly one notification');
RESET ROLE;

SET LOCAL ROLE anon;
SELECT throws_ok('SELECT * FROM public.aglabs_order_snapshots', '42501', NULL, 'guest cannot read orders');
SELECT throws_ok('SELECT * FROM public.aglabs_order_handoffs', '42501', NULL, 'guest cannot read handoffs');
RESET ROLE;

SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claim.sub" TO '71000000-0000-4000-8000-000000000001';
SELECT is((SELECT count(*) FROM public.aglabs_order_snapshots), 2::bigint, 'owner only sees own orders');
SELECT is((SELECT status FROM public.aglabs_order_snapshots WHERE reference = 'DEMO-01'), 'pronto', 'read never falls through to another company');
SELECT throws_ok($$UPDATE public.aglabs_order_snapshots SET status = 'concluido'$$, '42501', NULL, 'owner cannot edit projections');
SELECT throws_ok($$SELECT pg_temp.snap('test.order_account_a','DEMO-03',1,'recebido')$$, '42501', NULL, 'owner cannot invoke internal order RPC');
SELECT throws_ok($$SELECT pg_temp.handoff(3,'74000000-0000-4000-8000-000000000001','claimed')$$, '42501', NULL, 'owner cannot invoke internal handoff RPC');
UPDATE public.notifications SET read_at = now() WHERE type = 'agent_handoff_requested';
SELECT is((SELECT state FROM public.aglabs_order_handoffs), 'called', 'reading a notice does not claim the conversation');
SET LOCAL "request.jwt.claim.sub" TO '71000000-0000-4000-8000-000000000002';
SELECT is((SELECT status FROM public.aglabs_order_snapshots WHERE reference = 'DEMO-01'), 'confirmado', 'other company sees only its own same-reference order');
SELECT is((SELECT count(*) FROM public.aglabs_order_handoffs), 0::bigint, 'other entitled tenant cannot read this handoff');
SET LOCAL "request.jwt.claim.sub" TO '71000000-0000-4000-8000-000000000003';
SELECT is((SELECT count(*) FROM public.aglabs_order_snapshots), 0::bigint, 'viewer cannot read orders even from entitled tenant');
SELECT is((SELECT count(*) FROM public.aglabs_order_handoffs), 0::bigint, 'viewer cannot read handoffs');
RESET ROLE;

SET LOCAL ROLE service_role;
SELECT ok(pg_temp.handoff(4,'74000000-0000-4000-8000-000000000001','claimed'), 'claimed event switches sticker to green');
SELECT is(pg_temp.handoff(3,'74000000-0000-4000-8000-000000000001','called','71000000-0000-4000-8000-000000000001'), false, 'out-of-order call cannot overwrite claimed');
SELECT is(pg_temp.handoff(5,'74000000-0000-4000-8000-000000000001','called','71000000-0000-4000-8000-000000000001'), false, 'same request cannot regress even at a higher revision');
SELECT ok(pg_temp.handoff(6,'74000000-0000-4000-8000-000000000001','closed'), 'closed event removes active sticker');
SELECT is(pg_temp.handoff(7,'74000000-0000-4000-8000-000000000001','claimed'), false, 'closed request cannot be reopened');
SELECT ok(pg_temp.handoff(8,'74000000-0000-4000-8000-000000000002','called','71000000-0000-4000-8000-000000000001'), 'a new request on the same thread can notify again');
SELECT is(pg_temp.handoff(9,'74000000-0000-4000-8000-000000000001','claimed'), false, 'a previously notified request cannot replace a newer request');
RESET ROLE;

DELETE FROM public.aglabs_account_modules WHERE account_id = current_setting('test.order_account_a')::uuid;
SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claim.sub" TO '71000000-0000-4000-8000-000000000001';
SELECT is((SELECT count(*) FROM public.aglabs_order_snapshots), 0::bigint, 'revoking the grant also revokes direct order reads');
SELECT is((SELECT count(*) FROM public.notifications WHERE type = 'agent_handoff_requested'), 0::bigint, 'revoking the grant hides even existing handoff notifications');
RESET ROLE;
DELETE FROM public.conversations WHERE id = '73000000-0000-4000-8000-000000000001';
SELECT is((SELECT conversation_id FROM public.aglabs_order_snapshots WHERE reference = 'DEMO-01' AND account_id = current_setting('test.order_account_a')::uuid), NULL::uuid, 'deleting the conversation unlinks but never loses the order');
SELECT is((SELECT count(*) FROM public.aglabs_order_handoffs), 0::bigint, 'deleting the conversation removes the associated handoff');

-- Retained an unlinked order, then revoked. An unrelated invite must not
-- silently delete its projection and allow the account to vanish.
INSERT INTO public.aglabs_account_modules(account_id, module_key) VALUES (current_setting('test.order_account_c')::uuid, 'orders');
SET LOCAL ROLE service_role;
SELECT pg_temp.snap('test.order_account_c','DEMO-03',1,'recebido');
RESET ROLE;
DELETE FROM public.aglabs_account_modules WHERE account_id = current_setting('test.order_account_c')::uuid;
INSERT INTO public.account_invitations(account_id, token_hash, role, created_by_user_id, expires_at)
VALUES (current_setting('test.order_account_b')::uuid, 'orders-keep-revoked', 'agent',
  '71000000-0000-4000-8000-000000000002', now() + interval '1 hour');
SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claim.sub" TO '71000000-0000-4000-8000-000000000004';
SELECT throws_ok($$SELECT public.redeem_invitation('orders-keep-revoked')$$, '23505', NULL,
  'accepting an invite cannot delete a revoked account with an unlinked order');
RESET ROLE;
SELECT is((SELECT count(*) FROM public.aglabs_order_snapshots WHERE reference = 'DEMO-03'), 1::bigint, 'retained projection survives an invitation');

SELECT * FROM finish();
ROLLBACK;

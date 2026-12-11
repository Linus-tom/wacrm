BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path = public, extensions;
SELECT plan(15);

INSERT INTO auth.users(id,email,raw_user_meta_data)
 VALUES('98000000-0000-4000-8000-000000000001','sync-guard@example.invalid','{}');
SELECT set_config('test.guard_account',account_id::text,true) FROM public.profiles
 WHERE user_id='98000000-0000-4000-8000-000000000001';
INSERT INTO public.aglabs_account_modules(account_id,module_key)
 VALUES(current_setting('test.guard_account')::uuid,'agenda');
INSERT INTO public.aglabs_agenda_professionals(account_id,id,display_name)
 VALUES(current_setting('test.guard_account')::uuid,'98100000-0000-4000-8000-000000000001','Sync fictício');
INSERT INTO public.aglabs_agenda_google_connections(account_id,professional_id,status,calendar_id,refresh_token)
 VALUES(current_setting('test.guard_account')::uuid,'98100000-0000-4000-8000-000000000001','active','original','original-refresh');

CREATE FUNCTION pg_temp.sync_write(op text, payload jsonb, token text DEFAULT 'original-refresh', calendar text DEFAULT 'original')
RETURNS boolean LANGUAGE sql SECURITY INVOKER AS $$
 SELECT public.aglabs_agenda_google_sync_current(current_setting('test.guard_account')::uuid,
 '98100000-0000-4000-8000-000000000001',calendar,token,op,payload);
$$;

SELECT ok(NOT (SELECT prosecdef FROM pg_proc WHERE oid=
 'public.aglabs_agenda_google_sync_current(uuid,uuid,text,text,text,jsonb)'::regprocedure), 'sync guard does not bypass RLS');
SET LOCAL ROLE anon;
SELECT throws_ok($$SELECT pg_temp.sync_write('finish','{}')$$,'42501',NULL,'anon cannot execute sync writes');
RESET ROLE;
SET LOCAL ROLE authenticated;
SELECT throws_ok($$SELECT pg_temp.sync_write('finish','{}')$$,'42501',NULL,'browser sessions cannot execute sync writes');
RESET ROLE;
SET LOCAL ROLE service_role;

SELECT is(pg_temp.sync_write('apply','{"event_id":"original-event","kind":"booking","starts_at":"2030-01-01T13:00:00Z","ends_at":"2030-01-01T14:00:00Z","title":"Original","cancelled":false}'),true,'current connection imports an event');
SELECT is((SELECT count(*) FROM public.aglabs_agenda_reservations WHERE account_id=current_setting('test.guard_account')::uuid),1::bigint,'exactly one event imported');

UPDATE public.aglabs_agenda_google_connections SET calendar_id='replacement',refresh_token='replacement-refresh'
 WHERE account_id=current_setting('test.guard_account')::uuid;
SELECT is(pg_temp.sync_write('apply','{"event_id":"late-event","kind":"booking","starts_at":"2030-01-02T13:00:00Z","ends_at":"2030-01-02T14:00:00Z","title":"Late","cancelled":false}'),false,'late import is rejected after reconnection');
SELECT is((SELECT count(*) FROM public.aglabs_agenda_reservations WHERE google_event_id='late-event'),0::bigint,'late event was not stored');
SELECT is(pg_temp.sync_write('apply','{"event_id":"replacement-event","kind":"booking","starts_at":"2030-01-03T13:00:00Z","ends_at":"2030-01-03T14:00:00Z","title":"Replacement","cancelled":false}',
 'replacement-refresh','replacement'),true,'replacement connection imports its own event');
SELECT is(pg_temp.sync_write('finish','{"sync_token":"late-token","full_time_min":"2029-01-01T00:00:00Z","seen":[]}'),false,'late full read cannot clean replacement events');
SELECT ok((SELECT cancelled_at IS NULL FROM public.aglabs_agenda_reservations WHERE google_event_id='replacement-event'),'replacement event remains active');
SELECT is(pg_temp.sync_write('ack',jsonb_build_object('id',(SELECT id FROM public.aglabs_agenda_reservations WHERE google_event_id='replacement-event'),
 'updated_at',now(),'has_event',true,'event_id','wrong-event','was_cancelled',false)),false,'late acknowledgement is rejected');
SELECT is((SELECT google_event_id FROM public.aglabs_agenda_reservations WHERE title='Replacement'),'replacement-event','late acknowledgement did not change the remote identity');
SELECT throws_ok($$SELECT pg_temp.sync_write('unknown','{}','replacement-refresh','replacement')$$,'22023',NULL,'unknown operations fail closed');

DELETE FROM public.aglabs_account_modules WHERE account_id=current_setting('test.guard_account')::uuid AND module_key='agenda';
SELECT is(pg_temp.sync_write('apply','{"event_id":"revoked-event","kind":"booking","starts_at":"2030-01-04T13:00:00Z","ends_at":"2030-01-04T14:00:00Z","title":"Revoked","cancelled":false}',
 'replacement-refresh','replacement'),false,'revocation rejects in-flight sync writes');
SELECT is((SELECT count(*) FROM public.aglabs_agenda_reservations WHERE google_event_id='revoked-event'),0::bigint,'revoked event was not stored');

RESET ROLE;
SELECT * FROM finish();
ROLLBACK;

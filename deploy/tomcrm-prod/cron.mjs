import { setTimeout as wait } from 'node:timers/promises';

const secret = process.env.AUTOMATION_CRON_SECRET;
if (!secret || !/^[a-f0-9]{64}$/.test(secret)) {
  console.error('Segredo do agendador ausente ou inválido');
  process.exit(1);
}

const routes = [
  '/api/automations/cron',
  '/api/flows/cron',
  '/api/aglabs/broadcast-queue',
  // AG LABS: handoff reminders and auto-resume (Transferências).
  '/api/aglabs/attendant/cron',
  // AG LABS: Google Agenda sync (each route returns early when off).
  '/api/aglabs/agenda/google/cron',
];

// One loop; no concurrent calls to the same route from this worker.
while (true) {
  const start = Date.now();
  await Promise.all(routes.map(async (route) => {
    try {
      const response = await fetch(`http://app:3000${route}`, {
        headers: { 'x-cron-secret': secret },
        signal: AbortSignal.timeout(50_000),
        redirect: 'error',
      });
      await response.body?.cancel();
      console[response.ok ? 'info' : 'error'](`${route} HTTP ${response.status}`);
    } catch {
      console.error(`${route} indisponível/timeout`);
    }
  }));
  await wait(Math.max(1000, 60_000 - (Date.now() - start)));
}

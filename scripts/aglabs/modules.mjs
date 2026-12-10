#!/usr/bin/env node
// AG LABS: grant, revoke or list a company's modules (docs/aglabs/MODULOS.md).
//
// Runs where the CRM runs (needs NEXT_PUBLIC_SUPABASE_URL and
// SUPABASE_SERVICE_ROLE_KEY), for example:
//   docker exec -i <app> node - < scripts/aglabs/modules.mjs --account <uuid> [--enable agenda] [--disable orders]
// Without --enable/--disable it only lists. Prints no secrets.
const KNOWN = ['agenda', 'orders'];
const args = process.argv.slice(2);
const opt = (name) => {
  const i = args.indexOf(`--${name}`);
  return i === -1 ? null : args[i + 1];
};

const SB = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SK = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!SB || !SK) throw new Error('Run inside the CRM (Supabase env missing).');
const account = opt('account');
if (!/^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i.test(account ?? ''))
  throw new Error('Use --account <uuid da empresa>.');
const list = (value) => (value ?? '').split(',').map((m) => m.trim()).filter(Boolean);
const enable = list(opt('enable'));
const disable = list(opt('disable'));
for (const m of [...enable, ...disable]) if (!KNOWN.includes(m)) throw new Error(`Módulo desconhecido: ${m}`);

const headers = { apikey: SK, Authorization: `Bearer ${SK}`, 'Content-Type': 'application/json' };
async function rest(path, init = {}) {
  const res = await fetch(`${SB}/rest/v1/${path}`, { ...init, headers: { ...headers, ...(init.headers ?? {}) } });
  const text = await res.text();
  if (!res.ok) throw new Error(`${res.status} ${path.split('?')[0]}: ${text.slice(0, 300)}`);
  return text ? JSON.parse(text) : null;
}

const [acc] = await rest(`accounts?id=eq.${account}&select=id,name`);
if (!acc) throw new Error('Empresa não encontrada.');
if (enable.length)
  await rest('aglabs_account_modules?on_conflict=account_id,module_key', {
    method: 'POST',
    headers: { Prefer: 'resolution=ignore-duplicates,return=minimal' },
    body: JSON.stringify(enable.map((module_key) => ({ account_id: account, module_key }))),
  });
for (const m of disable)
  await rest(`aglabs_account_modules?account_id=eq.${account}&module_key=eq.${m}`, {
    method: 'DELETE',
    headers: { Prefer: 'return=minimal' },
  });
const rows = await rest(`aglabs_account_modules?account_id=eq.${account}&select=module_key&order=module_key`);
console.log(`Empresa "${acc.name}": ${rows.map((r) => r.module_key).join(', ') || 'sem módulos'}.`);

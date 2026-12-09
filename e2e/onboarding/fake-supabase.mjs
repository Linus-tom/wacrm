import { createServer } from 'node:http';
import { ACCOUNT, PROFILE, USER } from './fixtures.mjs';

// Only local, synthetic data. Browser-specific scenarios override these
// defaults through Playwright interception; Next middleware uses /user.
createServer((req, res) => {
  const { pathname } = new URL(req.url, 'http://127.0.0.1:38753');
  res.setHeader('access-control-allow-origin', '*');
  res.setHeader('access-control-allow-headers', '*');
  res.setHeader('access-control-allow-methods', 'GET, POST, PATCH, OPTIONS');
  res.setHeader('content-type', 'application/json');
  if (req.method === 'OPTIONS') return res.writeHead(204).end();
  const known = {
    '/auth/v1/user': USER,
    '/rest/v1/profiles': [PROFILE],
    '/rest/v1/accounts': [ACCOUNT],
  };
  const row =
    known[pathname] ?? (pathname.startsWith('/rest/v1/rpc/') ? null : []);
  res.end(JSON.stringify(row));
}).listen(38753, '127.0.0.1');

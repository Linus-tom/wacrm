/* Follow the CRM's palette when embedded; standalone captures use CSS defaults. */
(() => {
  if (window.parent === window) return;
  let source;
  try { source = window.parent.document.documentElement; } catch { return; }
  const target = document.documentElement;
  const tokens = ['background', 'foreground', 'card', 'muted-foreground', 'border', 'input', 'accent',
    'primary', 'primary-foreground', 'primary-hover', 'primary-soft', 'ring', 'status-good', 'status-warning'];
  function syncTheme() {
    const palette = window.parent.getComputedStyle(source);
    for (const token of tokens) {
      const value = palette.getPropertyValue(`--${token}`).trim();
      if (value) target.style.setProperty(`--tom-${token}`, value);
      else target.style.removeProperty(`--tom-${token}`);
    }
    target.dataset.mode = source.dataset.mode === 'light' ? 'light' : 'dark';
  }
  const observer = new MutationObserver(syncTheme);
  observer.observe(source, { attributes: true, attributeFilter: ['data-mode', 'data-theme'] });
  window.addEventListener('pagehide', () => observer.disconnect(), { once: true });
  syncTheme();
})();

/* In-memory display fixtures only. No network, credentials, or mutations. */
(() => {
  const now = Date.now();
  const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(now + 2 * 86400000));
  const orders = [
    ['DEMO-101', 'Marina (exemplo)', 'recebido', 'entrega', 'Buquê de rosas', 14900, true],
    ['DEMO-102', 'Rafael (exemplo)', 'em_producao', 'retirada', 'Arranjo de flores', 18900, false],
    ['DEMO-103', 'Clara (exemplo)', 'pronto', 'entrega', 'Cesta de presente', 21900, true],
    ['DEMO-104', 'André (exemplo)', 'saiu_para_entrega', 'entrega', 'Orquídea branca', 12900, false],
    ['DEMO-105', 'Beatriz (exemplo)', 'confirmado', 'retirada', 'Buquê de girassóis', 15900, false],
    ['DEMO-106', 'Lucas (exemplo)', 'concluido', 'retirada', 'Arranjo pequeno', 9900, false],
  ].map(([id, customer_name, status, delivery_mode, name, cents, agent], i) => {
    const created_at = new Date(now - (12 + i * 9) * 60000).toISOString();
    return { id, number: id, status, created_at, updated_at: created_at, request: { customer_name, delivery_mode, ...(status === 'confirmado' ? { delivery_date: day } : {}) },
      event: agent ? 'cloud:demo' : 'demo', payment: 'confirmado', freight_cents: delivery_mode === 'entrega' ? 1500 : 0,
      subtotal_cents: cents, lines: [{ name, quantity: 1, unit_cents: cents, line_cents: cents }], audit: [{ action: 'recebido', created_at }] };
  });
  const paused = [
    {name: 'Marina (exemplo)', reason: 'handoff', note: 'Confirmar horário de entrega', resume_at: Math.floor(now/1000)+3120, last_human_at: Math.floor(now/1000)-480},
    {name: 'Rafael (exemplo)', reason: 'human', subject: 'Conferindo os itens do pedido', resume_at: Math.floor(now/1000)+2880, last_human_at: Math.floor(now/1000)-720},
  ];
  window.pedidosPreviewApi = (path, body) => {
    if (body !== undefined) throw Error('Prévia visual: nenhuma alteração é enviada.');
    const url = new URL(path, 'https://preview.invalid');
    switch (url.pathname) {
      case '/api/session': return {csrf:'preview'};
      case '/api/human': return { paused, idle_seconds:3600 };
      case '/api/orders': {
        const history = url.searchParams.get('view') === 'history';
        const status = url.searchParams.get('status');
        return { orders: orders.filter((row) => history ? row.status === 'concluido' : row.status !== 'concluido' && filterMatch(row, status)), has_more: false };
      }
      case '/api/recovery-notices': return {notices:[]};
      default: {
        const row = orders.find(({id}) => url.pathname === `/api/orders/${id}`);
        if (row) return {order: row};
        throw Error('Ação indisponível na prévia visual.');
      }
    }
  };
  document.addEventListener('submit', (event) => {
    if (event.target.id === 'report-form') event.preventDefault();
  });
})();

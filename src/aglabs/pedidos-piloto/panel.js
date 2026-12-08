"use strict";
const $ = (id) => document.getElementById(id);
const orderPageId = document.body.dataset.orderId ? new URLSearchParams(location.search).get("id") : "";
const isOrderPage = Boolean(orderPageId);
const labels = { recebido: "Novo", pagamento_pendente: "Novo", confirmado: "Aceito",
  em_producao: "Em produção", pronto: "Pronto", saiu_para_entrega: "Em entrega",
  concluido: "Concluído", cancelado: "Cancelado", aceitar_pedido: "Aceitar pedido",
  confirmar_pagamento: "Pagamento conferido" };
// Etapas: Novo -> Aceito (agendado p/ outro dia ou em produção) -> Pronto (entrega: saiu p/ entrega) -> Concluído.
const spToday = () => new Intl.DateTimeFormat("en-CA",{timeZone:"America/Sao_Paulo"}).format(new Date());
const scheduledLater = row => typeof row.request?.delivery_date === "string" && row.request.delivery_date.length === 10 && row.request.delivery_date > spToday();
const dayMonth = iso => `${iso.slice(8,10)}/${iso.slice(5,7)}`;
const stageLabel = row => row.status === "confirmado" ? (scheduledLater(row) ? `Agendado · produção ${dayMonth(row.request.delivery_date)}` : "Em produção") : labels[row.status];
const filterMatch = (row,f) => !f || (f === "recebido" ? ["recebido","pagamento_pendente"].includes(row.status)
  : f === "confirmado" ? row.status === "confirmado" && scheduledLater(row)
  : f === "em_producao" ? row.status === "em_producao" || (row.status === "confirmado" && !scheduledLater(row))
  : f === "pronto" ? ["pronto","saiu_para_entrega"].includes(row.status) : row.status === f);
const money = n => n === null ? "A definir" : new Intl.NumberFormat("pt-BR", {style:"currency",currency:"BRL"}).format(n/100);
const pendingReviews = row => (row.review_notes || []).filter(note => note.status === 'pending');
const pendingPrice = row => pendingReviews(row).some(note => note.price_pending);
const importPending = row => Boolean(row.import_meta) && row.import_meta.acceptance === null && row.status !== 'cancelado';
const date = s => new Date(s).toLocaleString("pt-BR", {timeZone:"America/Sao_Paulo",dateStyle:"short",timeStyle:"short"});
let csrf = "", detailRow = null, pending = false, offset = 0, rows = [];
let historyRows = [], historyOffset = 0, settingsPending = false, detailStale = false;
let pollTimer = null, listController = null, generation = 0, opening = false, sessionEpoch = 0;
let confirmingAction = false;
let noticesGeneration = 0;
function el(tag, text, cls) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (cls) node.className = cls;
  return node;
}
function message(text) { $(isOrderPage && csrf ? "detail-feedback" : "feedback").textContent = text; }
async function api(path, body, signal) {
  if (signal?.aborted) throw new DOMException('Cancelled', 'AbortError');
  return window.pedidosPreviewApi(path, body);
}
function stopPolling() { clearTimeout(pollTimer); pollTimer = null; }
function cancelList() { generation++; listController?.abort(); }
function schedulePoll() {
  stopPolling();
  if (csrf && !document.hidden) pollTimer = setTimeout(poll, 12000);
}
async function poll() {
  if (!csrf || document.hidden) return;
  try { if (!pending) {
    if (isOrderPage) await refreshOrder(true);
    else { await loadList(false,true); loadHuman(); }
  } }
  catch (error) {
    if (error.name !== "AbortError" && csrf && !detailStale) {
      message("Sem atualização. Tentando novamente…");
      if (isOrderPage) $("refresh-order").hidden = false;
    }
  }
  finally { schedulePoll(); }
}
function showPreviewError() {
  sessionEpoch++;
  noticesGeneration++; $('notices-list').replaceChildren(); $('notices-view').hidden=true;
  $("action-dialog")?.close("cancel");
  stopPolling(); cancelList();
  $("settings-dialog").close(); $("settings").hidden = true; $("history-dialog")?.close(); $("history-list").replaceChildren(); historyRows = []; historyOffset = 0; $("workspace").hidden = true; $("preview-error").hidden = false;
  csrf = ""; detailRow = null; detailStale = false; rows = [];
  if ($("human-list")) { $("human-list").replaceChildren(); $("human-paused").hidden = true; }
  $("order-list").replaceChildren(); $("detail")?.replaceChildren();
}
function showWorkspace() { $("workspace").hidden = false; $("preview-error").hidden = true; $("settings").hidden = false; schedulePoll(); loadHuman(); }
function safeRun(fn) { return async event => { try { await fn(event); } catch (error) { if (error.name !== "AbortError") message(error.message); } }; }
async function loadList(append = false, automatic = false, appendHistory = false) {
  if (listController) {
    if (automatic) return;
    cancelList();
  }
  const controller = new AbortController();
  listController = controller;
  const version = ++generation, filter = $("status-filter").value;
  const target = append ? offset+100 : automatic ? offset : 0;
  try {
    async function pages(view, lastPage, status = "") {
      let collected = [], data;
      for (let page = 0; page <= lastPage; page += 100) {
        data = await api(`/api/orders?view=${view}&status=${encodeURIComponent(status)}&offset=${page}`, undefined, controller.signal);
        collected = collected.concat(data.orders);
        if (!data.has_more) break;
      }
      return {collected, data};
    }
    const historyTarget = appendHistory ? historyOffset + 100 : historyOffset;
    const [activePage, historyPage] = await Promise.all([
      pages("active", target, filter), pages("history", historyTarget)
    ]);
    const collected = activePage.collected, data = activePage.data;
    const history = historyPage.collected, historyData = historyPage.data;
    if (version !== generation || pending || !csrf) return;
    historyOffset = Math.floor(Math.max(0,history.length-1)/100)*100;
    $("history-more").hidden = !historyData.has_more;
    if (JSON.stringify(historyRows) !== JSON.stringify(history)) { historyRows = history; renderHistory(); }
    offset = Math.floor(Math.max(0,collected.length-1)/100)*100;
    const changed = JSON.stringify(rows) !== JSON.stringify(collected);
    rows = collected;
    $("load-more").hidden = !data.has_more;
    $("list-info").textContent = `${rows.length} pedido${rows.length === 1 ? "" : "s"}`;
    if (changed) renderList();
    if ($("feedback").textContent.startsWith("Sem atualização")) $("feedback").textContent = "";
  } finally { if (listController === controller) listController = null; }
}
function renderList() {
  const active = document.activeElement;
  const focusCard = active?.closest(".order-card");
  const focusControl = active?.matches(".card-print") ? ".card-print" : active?.matches(".card-action") ? ".card-action" : ".order-open";
  $("list-info").textContent = `${rows.length} pedido${rows.length === 1 ? "" : "s"}`;
  const list = $("order-list"); list.replaceChildren();
  const agendado = row => row.status === "confirmado" && scheduledLater(row);
  const ordered = rows.filter(row => !agendado(row)).concat(rows.filter(agendado));
  if (!rows.length) list.append(el("p", "Nenhum pedido nesta etapa.", "empty"));
  for (const row of ordered) {
    const card = el("article", undefined, "order-card"); card.dataset.id = row.id;
    if (String(row.event || "").startsWith("cloud:")) { card.classList.add("order-card--agent"); card.title = "Pedido fechado pelo agente"; }
    const open = orderLink(row,"order-open");
    open.append(el("strong", row.request.customer_name));
    const [first, ...remaining] = row.lines || [];
    if (first) {
      const product = el("span", first.name, "card-product");
      product.title = first.name;
      open.append(product);
      if (remaining.length) open.append(el("span", `+ ${remaining.length} ${remaining.length === 1 ? "item" : "itens"}`, "card-more-items"));
    }
    open.append(el("small", `${date(row.created_at)} · ${row.request.delivery_mode === "retirada" ? "Retirada" : "Entrega"}`));
    const meta = el("div", undefined, "meta");
    meta.append(el("span", stageLabel(row), "badge"), el("span", money(row.freight_cents === null ? row.subtotal_cents : row.subtotal_cents + row.freight_cents), "money"));
    open.append(meta); card.append(open);
    if (pendingReviews(row).length) meta.append(el('span','Conferir com a equipe','badge review-badge'));
    const next = primaryAction(row);
    if (next) {
      const actions = el("div", undefined, "card-actions");
      if (next.action || next.confirmChange) {
        const button = el("button",next.label,`card-action ${actionTone(next)}`.trim()); button.type = "button"; button.disabled = pending;
        button.addEventListener("click",safeRun(() => next.confirmChange ? confirmReview(row) : updateOrder(row,next.action))); actions.append(button);
      } else {
        const link = orderLink(row,`card-action card-link ${actionTone(next)}`.trim(),next.review ? "#freight" : next.importReview ? "#vitrine-accept" : next.reviewOpen ? "#conferencia" : "");
        link.textContent = next.label; actions.append(link);
      }
      actions.append(cardPrintLink(row));
      card.append(actions);
    }
    list.append(card);
  }
  if (focusCard) {
    const card = list.querySelector(`.order-card[data-id="${CSS.escape(focusCard.dataset.id)}"]`);
    (card?.querySelector(focusControl + ":not(:disabled)") || card?.querySelector(".order-open") || $("status-filter")).focus({preventScroll:true});
  }
}
function cardPrintLink(row) {
  const link = el("a", undefined, "secondary icon-button card-print");
  link.href = `pedido.html?id=${encodeURIComponent(row.id)}#impressao`;
  link.target = "_blank";
  link.rel = "noopener";
  link.title = "Imprimir pedido";
  link.setAttribute("aria-label", "Imprimir pedido");
  const namespace = "http://www.w3.org/2000/svg";
  const icon = document.createElementNS(namespace, "svg");
  icon.setAttribute("viewBox", "0 0 24 24");
  icon.setAttribute("aria-hidden", "true");
  const path = document.createElementNS(namespace, "path");
  path.setAttribute("d", "M6 9V3h12v6M6 17H3V9h18v8h-3M6 14h12v7H6z");
  icon.append(path);
  link.append(icon);
  return link;
}
function actionTone(next) {
  if (!next) return "";
  if (next.confirmChange) return "tone-change";
  if (next.action === "aceitar_pedido" || next.review || next.reviewOpen || next.importReview) return "tone-accept";
  if (next.action === "pronto") return "tone-ready";
  if (next.action === "saiu_para_entrega") return "tone-out";
  if (next.action === "concluido" || next.action === "receber_e_concluir") return "tone-done";
  return "";
}
function primaryAction(row) {
  if (["cancelado","concluido"].includes(row.status)) return null;
  if (importPending(row)) return {label:'Aceitar pedido',importReview:true};
  if ((row.review_notes || []).some(note=>note.status==='pending' && note.kind==='change')) return {label:'Conferir alteração',confirmChange:true};
  if ((row.review_notes || []).some(note=>note.status==='pending' && note.price_pending) && ['recebido','pagamento_pendente'].includes(row.status)) return {label:'Aceitar pedido',reviewNote:true,reviewOpen:true};
  if (["recebido","pagamento_pendente"].includes(row.status)) {
    if (row.freight_cents === null) return {label:"Aceitar pedido",review:true};
    return {action:"aceitar_pedido",label:"Aceitar pedido"};
  }
  if (row.status === "confirmado") {
    if ((row.payment !== "confirmado" && row.request.payment_terms !== 'on_delivery') || row.freight_cents === null) return {label:"Pendência no pedido"};
    if (scheduledLater(row)) return {label:`Produção em ${dayMonth(row.request.delivery_date)}`};
    return {action:"pronto",label:"Marcar como pronto"};
  }
  if (row.status === "em_producao") return {action:"pronto",label:"Marcar como pronto"};
  if (row.status === "pronto" && row.request.delivery_mode === "entrega") return {action:"saiu_para_entrega",label:"Saiu para entrega"};
  if (row.status === 'saiu_para_entrega' && row.request.payment_terms === 'on_delivery' && row.payment === 'pendente') return {action:'receber_e_concluir',label:'Recebido · concluir entrega'};
  return {action:"concluido",label:row.request.delivery_mode === 'retirada' ? 'Confirmar retirada' : 'Confirmar entrega'};
}
function markStale() {
  if (!isOrderPage || !detailRow) return;
  $("action-dialog")?.close("cancel");
  detailStale = true;
  $("refresh-order").hidden = false;
  $("detail").querySelectorAll("button").forEach(button => { button.disabled = true; });
  message("Este pedido mudou. Recarregue os dados antes de salvar.");
}
function askOrderAction(title, text, label, trigger) {
  const dialog = el("dialog", undefined, "order-action-dialog");
  dialog.id = "action-dialog";
  const heading = el("h2", title);
  heading.id = "action-dialog-title";
  const description = el("p", text);
  description.id = "action-dialog-description";
  dialog.setAttribute("aria-labelledby", heading.id);
  dialog.setAttribute("aria-describedby", description.id);
  const form = el("form"); form.method = "dialog";
  const back = el("button", "Voltar", "secondary"); back.value = "cancel"; back.autofocus = true;
  const accept = el("button", label); accept.value = "apply";
  form.append(back, accept);
  dialog.append(heading, description, form);
  document.body.append(dialog);
  confirmingAction = true;
  return new Promise(resolve => {
    dialog.addEventListener("close", () => {
      const approved = dialog.returnValue === "apply";
      dialog.remove();
      confirmingAction = false;
      if (trigger?.isConnected && !trigger.disabled && csrf) trigger.focus({preventScroll:true});
      resolve(approved);
    }, {once:true});
    dialog.showModal();
  });
}
async function updateOrder(row, action) {
  if (pending || confirmingAction || detailStale || !action) return;
  const trigger = document.activeElement;
  const focusedCard = trigger?.closest(".order-card");
  const restoreCard = focusedCard?.dataset.id;
  if (action === "receber_e_concluir") {
    const epoch = sessionEpoch;
    const amount = money(row.subtotal_cents + row.freight_cents);
    const approved = await askOrderAction("Receber e concluir entrega",
      `Registre o recebimento de ${amount} e encerre a entrega.`, "Registrar recebimento", trigger);
    if (!approved || epoch !== sessionEpoch || pending || detailStale) return;
  }
  pending = true; stopPolling(); cancelList();
  const controls = [...document.querySelectorAll("button.card-action, .actions button, .freight-form button, .freight-form input, .freight-form select, #refresh-order")];
  const states = controls.map(node => node.disabled);
  controls.forEach(node => { node.disabled = true; }); message("Salvando…");
  let fresh;
  try {
    fresh = await api("/api/orders/"+row.id, {revision:row.revision,action});
    if (isOrderPage) fresh.photos=detailRow?.photos || [];
    rows = rows.map(r => r.id === fresh.id ? fresh : r).filter(r => r.status !== "concluido" && filterMatch(r,$("status-filter").value));
    if (fresh.status === "concluido") { historyRows = [fresh,...historyRows.filter(r => r.id !== fresh.id)]; renderHistory(); }
    if (isOrderPage) {
      renderDetail(fresh);
      focusDetailAction();
    }
    message("");
  } catch (error) { message(error.name === "AbortError" ? "Não foi possível conferir. Aguarde a atualização." : error.message); }
  finally {
    pending = false;
    if (!isOrderPage) renderList();
    controls.forEach((node, i) => { if (!detailStale || !$("detail")?.contains(node)) node.disabled = states[i]; });
    if (restoreCard && csrf) {
      const card = document.querySelector(`.order-card[data-id="${CSS.escape(restoreCard)}"]`);
      (card?.querySelector(".card-action:not(:disabled)") || card?.querySelector(".order-open") || $("status-filter")).focus({preventScroll:true});
    }
    schedulePoll();
  }
}
function focusDetailAction() {
  ($("detail").querySelector(".primary-action:not(:disabled)") || $("print-order")).focus({preventScroll:true});
}
function editingDetails() {
  const root = $("detail");
  return confirmingAction || Boolean(root.querySelector("#freight-form:not([hidden]), details[open] .review-form, #vitrine-accept.touched"));
}
async function refreshOrder(automatic = false) {
  if (pending || opening || (automatic && detailStale)) return;
  opening = true;
  const previous = detailRow;
  try {
    const path = "/api/orders/" + encodeURIComponent(orderPageId);
    if (automatic && previous) {
      const current = await api(path);
      if (pending || detailRow !== previous) return;
      if (current.revision === previous.revision) {
        if ($("detail-feedback").textContent.startsWith("Sem atualização")) message("");
        $("refresh-order").hidden = true;
        return;
      }
      if (editingDetails()) { markStale(); return; }
    }
    const row = await api(path + "?include=photos");
    if (pending || detailRow !== previous) return;
    if (automatic && editingDetails()) { markStale(); return; }
    const restoreFocus = $("detail").contains(document.activeElement) || document.activeElement === $("refresh-order");
    renderDetail(row); message("");
    if (restoreFocus) focusDetailAction();
  } finally { opening = false; }
}
function renderDetail(row) {
  detailRow = row; detailStale = false;
  $("refresh-order").hidden = true;
  const root = $("detail"); root.replaceChildren();
  const heading = el("div",undefined,"detail-heading");
  const badge = el("span",stageLabel(row),"badge"); badge.id = "detail-status";
  heading.append(el("h2",row.request.customer_name),badge); root.append(heading);
  if (pendingReviews(row).length) heading.append(el('span','Conferir com a equipe','badge review-badge'));
  if (row.import_meta) heading.append(el('span','Vitrine · Vendizap','badge review-badge'));
  root.append(el("p",`${row.request.delivery_mode === "retirada" ? "Retirada na loja" : "Entrega"} · ${date(row.created_at)}`,"muted"));
  const schedule = [row.request.delivery_date, row.request.delivery_time, row.request.delivery_period].filter(Boolean).join(" · ");
  if (schedule) root.append(el("p",schedule,"muted"));
  if (row.request.payment_terms === 'on_delivery') root.append(el('p',row.payment === 'confirmado' ? 'Pagamento recebido na entrega' : 'Pagamento na entrega · a receber','muted'));
  for (const [index,item] of row.lines.entries()) {
    const line = el("div",undefined,"line-item");
    if (isOrderPage) {
      const photo=row.photos?.[index];
      const figure=el("figure",undefined,"order-photo");
      if (photo) { const image=el("img"); image.src=photo.url; image.alt="Foto de referência do produto"; image.addEventListener("error",()=>{image.remove();figure.prepend(el("span","Foto indisponível"));}); figure.append(image,el("figcaption",photo.caption)); }
      else figure.append(el("span","Sem foto disponível"));
      line.append(figure);
    }
    const description = el("div"); description.append(el("strong",item.name),el("small",row.import_meta && item.unit_cents===null ? `${item.quantity} un. · cotação por lote` : `${item.quantity} × ${money(item.unit_cents)}`));
    line.append(description,el("span",money(item.line_cents),"money")); root.append(line);
  }
  if (row.request.delivery_mode === "entrega") {
    const freight = el("div",undefined,"line-item"); freight.append(el("span","Frete"),el("span",money(row.freight_cents))); root.append(freight);
  }
  const total = el("div",undefined,"total");
  total.append(el("span",row.freight_cents === null || pendingPrice(row) ? (importPending(row) ? "Subtotal informado na vitrine" : "Subtotal") : "Total"),el("span",money(row.freight_cents === null ? row.subtotal_cents : row.subtotal_cents+row.freight_cents))); root.append(total);
  if (row.import_meta) renderImportSource(root,row);
  if (isOrderPage) renderSavedFields(root,row);
  const actions = el("div",undefined,"actions"), next = primaryAction(row);
  if (next?.importReview) {
    if (isOrderPage) renderImportAccept(root,row);
    else { const link=orderLink(row,'primary-action card-link tone-accept','#vitrine-accept'); link.textContent=next.label; actions.append(link); }
  } else if (next) {
    const button = el("button",next.label,`primary-action ${actionTone(next) || "secondary"}`); button.disabled = !next.action && !next.review && !next.reviewOpen && !next.confirmChange; button.type = "button";
    button.addEventListener("click",safeRun(() => next.review ? showFreight() : next.confirmChange ? confirmReview(row) : next.reviewOpen ? openReview() : updateOrder(row,next.action))); actions.append(button);
  }
  if (actions.childElementCount) root.append(actions);
  const history = el("details"), audit = el("ol",undefined,"audit"); history.append(el("summary","Histórico"));
  for (const event of row.audit) {
    let label = labels[event.action] || event.action;
    try { const review = JSON.parse(event.action); if (review.type === 'freight_review') label = `Frete conferido · ${money(review.new_cents)}`; else if (review.type === 'recebido') label = 'Novo'; else if (review.type === 'additional_items') label='Adicional incluído'; else if (review.type === 'aceitar_pedido') label=review.production_started ? 'Aceito · produção iniciada' : 'Aceito'; } catch {}
    const line = el("li",label); line.append(el("small",date(event.created_at))); audit.append(line);
  }
  history.append(audit); root.append(history);
}
const differenceLabels={catalog_price_differs:'Preço da vitrine diferente do catálogo; vale a cotação da vitrine.',catalog_inactive:'Produto inativo no catálogo.',erp_stock_unavailable:'Saldo do ERP zerado; estoque não é reservado.',item_mapped_by_staff:'Código do produto definido pela equipe.',reported_variants_staff_checked:'Variantes informadas no texto conferidas.',freight_differs_from_source:'Frete diferente do informado na vitrine.',cod_roundtrip_freight:'Pagamento na entrega: frete de ida e volta (dobrado).'};
function renderImportSource(root,row) {
  const source=row.import_meta.source, section=el('section',undefined,'team-review vitrine-source');
  section.append(el('h3','Pedido da vitrine · valores informados'));
  section.append(el('p','Cotação informada pelo cliente; não confirma pagamento nem reserva estoque.','muted'));
  for (const [index,item] of source.items.entries()) {
    const known=source.import_catalog[index];
    section.append(el('p',`${item.quantity} × ${item.label} · ${money(item.quoted_amount_cents)}`));
    section.append(el('p',item.external_code ? `Código informado: ${item.external_code}${known.known ? ` · catálogo ${money(known.unit_cents)}${known.stock !== null ? ` · saldo ${known.stock}` : ''}` : ' · não encontrado no catálogo'}` : 'Sem código informado','muted'));
    for (const variant of item.reported_variants) section.append(el('p',`Variante: ${variant}`,'muted'));
  }
  const t=source.totals;
  section.append(el('p',`Itens ${money(t.subtotal_cents ?? null)} · entrega ${money(t.freight_cents ?? null)} · total ${money(t.total_cents ?? null)}`));
  const raw=el('details');raw.append(el('summary','Texto original da vitrine'),el('pre',source.raw_text,'review-text'));section.append(raw);
  const accepted=row.import_meta.acceptance;
  if (accepted) section.append(el('p',`Aceito com ${money(accepted.agreement.total_cents)}${accepted.agreement.differences.length ? ' · divergências conferidas' : ''}`,'muted'));
  root.append(section);
}
function renderImportAccept(root,row) {
  const source=row.import_meta.source, reported=source.reported || {};
  const form=el('form',undefined,'review-form vitrine-accept');form.id='vitrine-accept';form.noValidate=true;
  form.append(el('h3','Aceitar pedido'));
  form.append(el('p','Confira e complete os dados. Um único aceite registra a conferência da equipe.','muted'));
  const input=(label,value,attrs={})=>{const node=el(attrs.tag||'input');Object.assign(node,attrs.props||{});if(value!==undefined)node.value=value;return labeledControl(form,label,node);};
  const select=(label,options,value)=>{const node=el('select');for(const [v,t] of options){const o=el('option',t);o.value=v;node.append(o);}node.value=value;return labeledControl(form,label,node);};
  const name=input('Nome do cliente',row.request.customer_name,{props:{maxLength:120,required:true}});
  const mode=select('Entrega ou retirada',[['entrega','Entrega'],['retirada','Retirada na loja']],row.request.delivery_mode);
  const address=input('Endereço de entrega',row.request.address || reported.address || '',{tag:'textarea',props:{maxLength:500,rows:2}});
  const day=input('Data',row.request.delivery_date || '',{props:{type:'date',required:true}});
  const period=input('Faixa ou período',row.request.delivery_period || '',{props:{maxLength:120,required:true,placeholder:'manhã, tarde, imediato…'}});
  const terms=select('Pagamento',[['','Selecionar'],['advance','Antecipado (aceitar confirma o pagamento recebido)'],['on_delivery','Na entrega (frete de ida e volta)']],row.request.payment_terms || '');
  const vehicle=select('Veículo',[['','Selecionar'],['moto','Moto'],['carro','Carro']],row.request.freight_vehicle || '');
  const codes=row.lines.map((line,index)=>{
    if (line.code) { form.append(el('p',`Produto ${index+1}: ${line.name} · código exato ${line.code}`,'muted')); return {value:line.code}; }
    return input(`Código do catálogo para “${source.items[index].label}”`,'',{props:{maxLength:160,required:true}});
  });
  const summary=el('div',undefined,'vitrine-agreement');summary.setAttribute('aria-live','polite');form.append(summary);
  const agree=checkControl(form,'Conferi com o cliente os valores e as divergências acima.');
  const submit=el('button','Aceitar pedido','primary-action');submit.type='submit';form.append(submit);
  let agreement=null, sequence=0, timer=null, scheduledBody=null;
  const body=()=>{
    const value={source_sha256:source.source_sha256,customer_name:name.value.trim(),delivery_mode:mode.value,delivery_date:day.value,
      delivery_period:period.value.trim(),payment_terms:terms.value,item_codes:codes.map(c=>c.value.trim())};
    if (mode.value==='entrega') { value.address=address.value.trim(); if (vehicle.value) value.freight_vehicle=vehicle.value; }
    return value;
  };
  const refresh=async()=>{
    const current=++sequence; agreement=null; agree.checked=false; agree.disabled=true; submit.disabled=true;
    address.closest('.review-label').hidden=vehicle.closest('.review-label').hidden=mode.value!=='entrega';
    summary.replaceChildren(el('p','Calculando…','muted'));
    try {
      const data=await api(`/api/orders/${row.id}/import-preview`,body());
      if (current!==sequence) return;
      agreement=data.agreement; summary.replaceChildren();
      summary.append(el('p',`Produtos ${money(agreement.subtotal_cents)} · frete ${money(agreement.freight_cents)} · total ${money(agreement.total_cents)}`,'total'));
      for (const code of agreement.differences) summary.append(el('p',differenceLabels[code] || data.explanations[code] || code,'muted'));
      if (!agreement.differences.length) summary.append(el('p','Sem divergências em relação à vitrine.','muted'));
      agree.disabled=false; submit.disabled=false;
    } catch(error) { if (current===sequence && error.name!=='AbortError') summary.replaceChildren(el('p',error.message,'muted')); }
  };
  const schedule=()=>{const key=JSON.stringify(body());if(key===scheduledBody)return;scheduledBody=key;form.classList.add('touched');clearTimeout(timer);++sequence;agreement=null;agree.checked=false;agree.disabled=true;submit.disabled=true;summary.replaceChildren(el('p','Calculando…','muted'));timer=setTimeout(safeRun(refresh),300);};
  form.addEventListener('input',event=>{if(event.target!==agree)schedule();});form.addEventListener('change',event=>{if(event.target!==agree)schedule();});
  form.addEventListener('submit',safeRun(async event=>{
    event.preventDefault(); if (pending || detailStale || !agreement) return;
    if (!agree.checked) { agree.focus(); message('Confirme a conferência dos valores e divergências.'); return; }
    const value=body(); value.agreement=agreement;
    pending=true; stopPolling(); cancelList();
    const controls=[...form.querySelectorAll('button,input,select,textarea')];controls.forEach(n=>n.disabled=true);
    try {
      const fresh=await api('/api/orders/'+row.id,{revision:row.revision,action:'aceitar_pedido',import_review:value});
      fresh.photos=detailRow?.photos || []; renderDetail(fresh); message(''); focusDetailAction();
    } catch(error) { message(error.message); controls.forEach(n=>n.disabled=false); }
    finally { pending=false; schedulePoll(); }
  }));
  root.append(form);
  refresh().catch(()=>{});
  if (location.hash==='#vitrine-accept') requestAnimationFrame(()=>form.scrollIntoView({block:'start'}));
}
let reviewControlSequence=0;
function labeledControl(parent,label,control) {
  const wrap=el('div',undefined,'review-label'),text=el('label',label);
  control.id ||= `review-control-${++reviewControlSequence}`;text.htmlFor=control.id;
  wrap.append(text,control);parent.append(wrap);return control;
}
function checkControl(parent,label) {
  const input=document.createElement('input');input.type='checkbox';
  const wrap=el('label',undefined,'review-check');wrap.append(input,document.createTextNode(label));parent.append(wrap);return input;
}
async function saveReviewAction(row,path,body) {
  if (pending || detailStale) return;
  pending=true;stopPolling();cancelList();
  const controls=[...document.querySelectorAll('button,input,select,textarea')],states=controls.map(n=>n.disabled);controls.forEach(n=>n.disabled=true);
  try {
    await api(path,body);
    const fresh=await api(`/api/orders/${row.id}?include=photos`);
    rows=rows.map(old=>old.id===fresh.id ? fresh : old);renderDetail(fresh);message('');
  } finally {pending=false;controls.forEach((n,i)=>{if (!detailStale || !$('detail').contains(n)) n.disabled=states[i];});schedulePoll();}
}
function renderReviewDecision(section,row,note) {
  const outcomes={approved:'Aprovada e aplicada',declined:'Não atendida',acknowledged:'Conferência registrada'};
  if (note.status!=='pending') {
    const applied=note.outcome!=='approved' || Object.keys(note.applied_changes || {}).length;
    section.append(el('p',applied ? (outcomes[note.outcome] || 'Conferida pela equipe') : 'Conferida pela equipe','badge'));
    if (note.decision && !/^Conferido pela equipe/.test(note.decision)) section.append(el('p',note.decision,'review-text'));
    return;
  }
  if (supersededNote(row,note)) {
    section.classList.add('superseded');
    section.append(el('p','Versão anterior: vale a mais nova, logo abaixo. Ao conferir a nova, esta é fechada junto.','muted'));
    return;
  }
  if (note.kind==='payment_receipt') section.append(el('p','Confira o crédito na conta da loja antes de aceitar o pedido.','muted'));
  // Conferência compacta (dono, 08/12): um botão + confirmação; o que precisar a equipe acerta direto com o cliente.
  const confirmButton=el('button','Conferir','secondary review-confirm');confirmButton.type='button';
  confirmButton.addEventListener('click',safeRun(()=>confirmReview(row,note)));
  section.append(confirmButton);
  return;
  const details=el('details',undefined,'pending-review'),summary=el('summary','Conferir solicitação');details.append(summary);section.append(details);
  const form=el('form',undefined,'review-form compact-review');details.append(form);
  const select=el('select');
  const terminal=['concluido','cancelado'].includes(row.status);
  const options=note.kind==='change' ? (terminal ? [['declined','Não atender a alteração']] : [['approved','Aprovar alteração'],['declined','Não atender a alteração']]) : [['acknowledged','Registrar conferência'],['declined','Não atendida']];
  if (note.kind==='change' && !terminal && row.status!=='saiu_para_entrega') options.splice(1,0,['cancel','Cancelar o pedido']);
  for (const [value,label] of options) {const option=el('option',label);option.value=value;select.append(option);}
  labeledControl(form,'Decisão',select);
  const patch=el('div',undefined,'review-patch');form.append(patch);
  const group=el('select');
  const groups={address:'Endereço',schedule:'Data e horário',color:'Cor ou opção do produto',card:'Cartão',recipient:'Destinatário',other:'Outro detalhe'};
  for (const [value,label] of Object.entries(groups)) {const option=el('option',label);option.value=value;group.append(option);}
  labeledControl(patch,'O que vai mudar?',group);
  const fields=el('div',undefined,'review-fields');patch.append(fields);
  const observed=note.text.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
  group.value=/endere[cç]o|referencia|portao/.test(observed) ? 'address' : /horario|janela|\bdata\b|entre \d/.test(observed) ? 'schedule' : /\bcor\b|branc|vermelh|rosa|op[cç]ao/.test(observed) ? 'color' : /cartao|bilhete|mensagem|assinatura/.test(observed) ? 'card' : /destinatario|telefone|contato/.test(observed) ? 'recipient' : 'other';
  let collect=()=>({}),fieldsReady=true,fieldEpoch=0;
  const comment=el('details',undefined,'review-comment');comment.append(el('summary','Adicionar observação'));
  const decision=el('textarea');decision.rows=2;decision.maxLength=600;labeledControl(comment,'Observação da equipe',decision);form.append(comment);
  const price=checkControl(form,'Conferi os dados e o valor.');
  const save=el('button','Aplicar alteração','secondary');save.type='submit';form.append(save);
  const approve=()=>note.kind==='change' && select.value==='approved';
  const refresh=()=>{
    patch.hidden=!approve();
    comment.querySelector('summary').textContent=select.value==='declined' ? 'Motivo da decisão' : 'Adicionar observação';
    decision.required=select.value==='declined';comment.open=decision.required;
    price.parentElement.hidden=!approve() && select.value!=='cancel';price.required=!price.parentElement.hidden;
    price.parentElement.lastChild.textContent=select.value==='cancel' ? 'Conferi o cancelamento solicitado.' : 'Conferi os dados e o valor.';
    for (const input of fields.querySelectorAll('input,select,textarea,button')) input.disabled=!approve();
    save.textContent=select.value==='approved' ? 'Aplicar alteração' : select.value==='cancel' ? 'Cancelar pedido' : 'Registrar decisão';
    save.disabled=detailStale || (approve() && !fieldsReady);
  };
  function control(parent,key,label,{type='text',rows=2,limit=120,required=false}={}) {
    const input=el(type==='textarea' ? 'textarea' : 'input');
    if (type==='textarea') input.rows=rows;else input.type=type;
    input.value=row.request[key] || '';input.maxLength=limit;input.required=required;
    labeledControl(parent,label,input);return input;
  }
  function changed(values) {
    return Object.fromEntries(Object.entries(values).filter(([key,value])=>(row.request[key] ?? '')!==value));
  }
  function renderFields() {
    const epoch=++fieldEpoch;fields.replaceChildren();fieldsReady=true;
    if (group.value==='address') {
      const address=control(fields,'address','Novo endereço',{type:'textarea',limit:500,required:true});address.minLength=10;
      const more=el('details',undefined,'review-optional');more.append(el('summary','Complemento ou referência'));fields.append(more);
      const reference=control(more,'address_reference','Nova referência',{type:'textarea',rows:1,limit:500});
      const sameFreight=checkControl(fields,`Endereço conferido, com frete mantido em ${money(row.freight_cents)}.`);sameFreight.required=true;
      if (row.request.delivery_mode!=='entrega' || row.freight_cents===null) {
        fields.append(el('p',row.request.delivery_mode!=='entrega' ? 'Este pedido é para retirada.' : 'Confira o frete do pedido antes de mudar o endereço.','muted'));fieldsReady=false;
      }
      collect=()=>{
        if (!sameFreight.checked) throw Error('Confirme o frete combinado para o novo endereço.');
        return changed({address:address.value,address_reference:reference.value});
      };
    } else if (group.value==='schedule') {
      const date=control(fields,'delivery_date','Nova data',{type:'date',required:true});
      const period=control(fields,'delivery_period','Faixa de horário',{required:true});
      collect=()=>{
        const values=changed({delivery_date:date.value,delivery_period:period.value});
        if (Object.keys(values).length && row.request.delivery_time) values.delivery_time=null;
        return values;
      };
    } else if (group.value==='card') {
      const message=control(fields,'card_message','Mensagem do cartão',{type:'textarea',rows:3,limit:4000});
      const more=el('details',undefined,'review-optional');more.append(el('summary','Assinatura'));fields.append(more);
      const sender=control(more,'card_sender','Assinatura do cartão');
      collect=()=>changed({card_message:message.value,card_sender:sender.value});
    } else if (group.value==='recipient') {
      const name=control(fields,'recipient_name','Nome do destinatário');
      const phone=control(fields,'recipient_phone','Telefone do destinatário',{type:'tel',limit:40});
      collect=()=>changed({recipient_name:name.value,recipient_phone:phone.value});
    } else if (group.value==='other') {
      const detail=el('select');
      for (const [value,label] of [['assembly_notes','Montagem'],['delivery_notes','Entrega']]) {const option=el('option',label);option.value=value;detail.append(option);}
      labeledControl(fields,'Detalhe',detail);
      const text=control(fields,'assembly_notes','Novo detalhe',{type:'textarea',limit:1000});
      detail.addEventListener('change',()=>{text.value=row.request[detail.value] || '';});
      collect=()=>changed({[detail.value]:text.value});
    } else {
      const product=el('select');
      for (const line of row.lines) {const option=el('option',line.name);option.value=line.code;product.append(option);}
      labeledControl(fields,'Produto a personalizar',product);
      const choices=el('div',undefined,'review-fields');fields.append(choices);
      const feedback=el('p','Conferindo opções…','muted');fields.append(feedback);
      let loaded='';fieldsReady=false;
      async function loadOptions() {
        const requested=product.value,requestEpoch=++fieldEpoch;loaded='';fieldsReady=false;choices.replaceChildren();feedback.textContent='Conferindo opções…';refresh();
        try {
          const response=await api('/api/catalog/products?query='+encodeURIComponent(requested));
          if (requestEpoch!==fieldEpoch || !fields.isConnected || group.value!=='color') return;
          const found=response.products.find(item=>item.code===requested);
          if (!found?.variations.length) {feedback.textContent='Sem opções cadastradas. Use “Outro detalhe” para a montagem combinada.';return;}
          const saved=row.request.items.find(item=>item.code===requested)?.selections || [];
          for (const variation of found.variations) {
            const choice=el('select');choice.dataset.variation=variation.id;
            if (!variation.required) {const option=el('option','Sem opção');option.value='';choice.append(option);}
            for (const entry of variation.options) {const option=el('option',entry.name);option.value=entry.id;choice.append(option);}
            const old=saved.find(entry=>entry.variation_id===variation.id);
            if (old) choice.value=old.option_id;
            choice.required=variation.required;labeledControl(choices,variation.name,choice);
          }
          loaded=requested;fieldsReady=true;feedback.textContent='';
        } catch (error) {if (requestEpoch===fieldEpoch) feedback.textContent=error.message;}
        finally {if (requestEpoch===fieldEpoch) refresh();}
      }
      product.addEventListener('change',()=>{void loadOptions();});
      collect=()=>{
        if (loaded!==product.value) throw Error('Aguarde a conferência das opções do produto.');
        return {item_selections:[{code:loaded,selections:[...choices.querySelectorAll('select')].filter(choice=>choice.value).map(choice=>({variation_id:choice.dataset.variation,option_id:choice.value}))}]};
      };
      void loadOptions();
    }
    if (epoch===fieldEpoch || group.value==='color') refresh();
  }
  select.addEventListener('change',refresh);group.addEventListener('change',renderFields);renderFields();
  form.addEventListener('submit',safeRun(async event=>{
    event.preventDefault();
    const defaultDecision=select.value==='cancel' ? 'Cancelamento conferido e aprovado pela equipe.' : select.value==='approved' ? 'Alteração conferida e aprovada pela equipe.' : 'Conferência registrada pela equipe.';
    if (select.value==='declined' && !decision.value.trim()) throw Error('Informe o motivo da decisão.');
    const body={revision:row.revision,outcome:select.value==='cancel' ? 'approved' : select.value,decision:decision.value.trim() || defaultDecision};
    if (select.value==='cancel') body.changes={cancel_order:true};
    if (select.value==='approved') {
      if (!price.checked) throw Error('Confirme os dados e o valor antes de aplicar.');
      body.changes=collect();
      if (!Object.keys(body.changes).length) throw Error('Informe o novo dado combinado com o cliente.');
      body.no_price_change=true;
      if ('address' in body.changes) body.freight_confirmation={freight_cents:row.freight_cents,classification:['city_standard','outside_city','industrial','car_required'].includes(row.request.freight_classification) ? row.request.freight_classification : 'reviewed_other'};
    }
    await saveReviewAction(row,`/api/orders/${row.id}/reviews/${note.id}/resolve`,body);
  }));
  if (note.kind==='change' && !terminal && row.status!=='saiu_para_entrega') renderPostOrderAdditions(section,row,note);
}
function renderPostOrderAdditions(section,row,note) {
  const details=el('details');details.append(el('summary','Incluir produtos ou unidades adicionais'));section.append(details);
  const form=el('form',undefined,'review-form');details.append(form);
  const product=el('select');for (const line of row.lines) {const option=el('option',line.name);option.value=line.code;product.append(option);}labeledControl(form,'Produto',product);
  let searchProducts=[];
  const query=el('input');query.type='search';query.maxLength=120;labeledControl(form,'Ou buscar outro produto',query);
  const search=el('button','Buscar produto','secondary');search.type='button';form.append(search);
  const choices=el('div',undefined,'review-patch');form.append(choices);
  function refreshChoices() {
    choices.replaceChildren();
    const selected=searchProducts.find(item=>item.code===product.value);
    for (const variation of selected?.variations || []) {
      const select=el('select');select.dataset.variation=variation.id;
      if (!variation.required) {const option=el('option','Sem alteração');option.value='';select.append(option);}
      for (const choice of variation.options) {const option=el('option',choice.name);option.value=choice.id;select.append(option);}
      labeledControl(choices,variation.name,select);
    }
  }
  product.addEventListener('change',refreshChoices);
  search.addEventListener('click',safeRun(async()=>{
    if (query.value.trim().length<2) throw Error('Digite ao menos duas letras do produto.');
    search.disabled=true;
    try {
      const response=await api('/api/catalog/products?query='+encodeURIComponent(query.value.trim()));searchProducts=response.products;
      product.replaceChildren();
      for (const item of searchProducts) {const option=el('option',`${item.name} · ${money(item.unit_cents)}`);option.value=item.code;product.append(option);}
      if (!searchProducts.length) throw Error('Nenhum produto elegível encontrado. Tente um nome mais específico.');
      refreshChoices();
    } finally {search.disabled=false;}
  }));
  const quantity=el('input');quantity.type='number';quantity.min='1';quantity.max='20';quantity.value='1';quantity.required=true;labeledControl(form,'Quantidade adicional',quantity);
  const quote=el('button','Conferir novo total','secondary');quote.type='submit';form.append(quote);
  form.addEventListener('submit',safeRun(async event=>{
    event.preventDefault();
    const original=row.request.items.find(item=>item.code===product.value);
    const item={...(original || {code:product.value}),quantity:Number(quantity.value)};
    if (searchProducts.some(found=>found.code===product.value)) {
      const selections=[...choices.querySelectorAll('select')].filter(select=>select.value).map(select=>({variation_id:select.dataset.variation,option_id:select.value}));
      if (selections.length) item.selections=selections;else delete item.selections;
    }
    await saveReviewAction(row,`/api/orders/${row.id}/reviews/${note.id}/additions/quote`,{revision:row.revision,additions:[item]});
  }));
  const stored=note.additions_quote;
  if (!stored) return;
  const value=stored.quote || stored;
  if (value.revision!==row.revision) {details.append(el('p','O pedido mudou. Confira o novo total novamente.','muted'));return;}
  details.open=true;
  const commit=el('form',undefined,'review-form');details.append(commit);
  commit.append(el('h4','Adicionais desta cotação'));
  for (const item of value.additions) commit.append(el('p',`${item.quantity} × ${item.name} · ${money(item.line_cents)}`));
  commit.append(el('p',`Total anterior: ${money(value.old_total_cents)} · Novo total: ${money(value.total_cents)} · Diferença: ${money(value.difference_cents)}`));
  commit.append(el('p',`Condição válida até ${date(value.expires_at)}. Confira novamente se o pedido ou os produtos mudarem.`,'muted'));
  const agreed=checkControl(commit,'O cliente concordou com os produtos, a quantidade e o novo total.');agreed.required=true;
  const received=checkControl(commit,'Conferi o recebimento da diferença na conta da loja.');received.required=row.payment==='confirmado' && value.difference_cents>0;
  const decision=el('textarea');decision.maxLength=600;decision.rows=2;decision.required=true;labeledControl(commit,'Resumo combinado com o cliente',decision);
  const apply=el('button','Aplicar adicional aprovado','secondary');apply.type='submit';commit.append(apply);
  apply.disabled=Date.parse(value.expires_at)<=Date.now();
  commit.addEventListener('submit',safeRun(async event=>{
    event.preventDefault();
    await saveReviewAction(row,`/api/orders/${row.id}/reviews/${note.id}/additions/commit`,{revision:row.revision,quote_sha256:stored.sha256,buyer_agreed:agreed.checked,difference_received:received.checked,decision:decision.value});
  }));
}
function renderSavedFields(root,row) {
  for (const note of row.review_notes || []) {
    const section=el('section',undefined,'team-review'+(note.status==='pending' ? (note.kind==='change' ? ' pending-change' : ' pending-note') : ''));
    const noteTitles={change:'Alteração solicitada',payment_receipt:'Comprovante para conferência',aftercare:'Atendimento após o pedido'};
    section.append(el('h3',noteTitles[note.kind] || (note.status==='pending' ? 'Conferir com a equipe' : 'Conferido pela equipe')));
    section.append(el('p',note.text,'review-text'));
    if (note.kind) {
      renderReviewDecision(section,row,note);
      root.append(section);
      continue;
    }
    if (note.status==='pending') {
      if (note.price_pending) section.append(el('p','Orçamento pendente. Esta anotação não inclui cobrança.','muted'));
      const resolve=el('button','Conferir','secondary review-confirm');resolve.type='button';
      resolve.addEventListener('click',safeRun(async()=>{
        if (pending || detailStale) return;
        if (!window.confirm('Confirmar a conferência?\n\nNão gera cobrança extra: o que precisar, a equipe acerta direto com o cliente.')) return;
        pending=true;stopPolling();cancelList();
        const controls=[...document.querySelectorAll('button,input,select')];
        const states=controls.map(n=>n.disabled);controls.forEach(n=>n.disabled=true);
        try {
          await api(`/api/orders/${row.id}/reviews/${note.id}/resolve`,{revision:row.revision});
          const fresh=await api(`/api/orders/${row.id}?include=photos`);
          rows=rows.map(r=>r.id===fresh.id ? fresh : r);renderDetail(fresh);message('');
          focusDetailAction();
        } finally {pending=false;controls.forEach((n,i)=>{if (!detailStale || !$('detail').contains(n)) n.disabled=states[i];});schedulePoll();}
      }));
      section.append(resolve);
    }
    root.append(section);
  }
  for (const entry of row.addition_proposals || []) {
    const proposal=entry.proposal, section=el('section',undefined,'addition-proposal');
    section.append(el('h3','Adicional solicitado'));
    for (const item of proposal.additions) section.append(el('p',`${item.quantity} × ${item.name} · ${money(item.line_cents)}`));
    section.append(el('p',`Novo total: ${money(proposal.total_cents)}`));
    const apply=el('button','Incluir adicional combinado','secondary'); apply.type='button';
    apply.addEventListener('click',safeRun(async () => {
      if (pending || detailStale) return;
      pending=true; stopPolling();cancelList();
      const controls=[...document.querySelectorAll('button,input,select')];
      const states=controls.map(node=>node.disabled);controls.forEach(node=>node.disabled=true);
      try {
        await api(`/api/orders/${row.id}/additions/${proposal.id}`,{revision:row.revision,proposal_sha256:entry.sha256});
        const fresh=await api(`/api/orders/${row.id}?include=photos`);
        rows=rows.map(old=>old.id===fresh.id ? fresh : old);renderDetail(fresh);message('');
        focusDetailAction();
      } catch (error) { message(error.message); if (csrf) apply.focus(); }
      finally { pending=false;controls.forEach((node,i)=>{if (!detailStale || !$('detail').contains(node)) node.disabled=states[i];});schedulePoll(); }
    }));
    section.append(apply);root.append(section);
  }
  const names = {address:'Endereço',address_reference:'Referência',recipient_name:'Destinatário',recipient_phone:'Telefone do destinatário',
    assembly_notes:'Montagem',delivery_notes:'Entrega',card_message:'Mensagem',card_sender:'De',card_recipient:'Para'};
  const fields = el('dl',undefined,'saved-fields');
  if (row.buyer_phone) fields.append(el('dt','Telefone do comprador'),el('dd',row.buyer_phone));
  for (const [key,label] of Object.entries(names)) {
    if (row.request[key]) fields.append(el('dt',label),el('dd',row.request[key]));
  }
  if ('card_anonymous' in row.request) fields.append(el('dt','Cartão'),el('dd',row.request.card_anonymous ? 'Anônimo' : 'Identificado'));
  if (fields.childElementCount) root.append(fields);
  if (!importPending(row) && row.freight_cents === null && row.request.delivery_mode === 'entrega' && row.payment === 'pendente' && ['recebido','pagamento_pendente'].includes(row.status)) {
    if (!primaryAction(row)?.review) {
      const freight = el('button','Conferir frete','secondary'); freight.type = 'button';
      freight.addEventListener('click',showFreight); root.append(freight);
    }
    renderFreightForm(root,row);
  }
}
const freightLabels = {city_standard:'Na cidade · tarifa por veículo',outside_city:'Fora da cidade',industrial:'Área industrial',car_required:'Carro · grande/delicado',reviewed_other:'Outra condição conferida'};
function renderFreightForm(root,row) {
  const form = el('form',undefined,'freight-form'); form.id = 'freight-form'; form.hidden = true;
  const kind = el('select'); kind.id = 'freight-classification'; kind.required = true;
  const empty = el('option','Selecionar'); empty.value = ''; kind.append(empty);
  for (const [value,label] of Object.entries(freightLabels)) { const option = el('option',label); option.value=value; kind.append(option); }
  if (freightLabels[row.request.freight_classification]) kind.value = row.request.freight_classification;
  const kindLabel = el('label','Condição do frete'); kindLabel.htmlFor = kind.id;
  const amount = el('input'); amount.id='freight-amount'; amount.inputMode='decimal'; amount.required=true;
  amount.pattern='[0-9]+([.,][0-9]{1,2})?';
  const amountLabel = el('label','Frete (R$)'); amountLabel.htmlFor = amount.id;
  const acceptAfter = Boolean(primaryAction(row)?.review);
  const save = el('button',acceptAfter ? 'Salvar frete e aceitar pedido' : 'Salvar frete',acceptAfter ? 'tone-accept' : ''); save.type='submit';
  if (acceptAfter) form.append(el('p','Informe o frete combinado com o cliente. Ao salvar, o pedido já é aceito.','muted'));
  if (row.request.payment_terms === 'on_delivery') form.append(el('p','Frete final com ida e volta do entregador.','muted'));
  form.append(kindLabel,kind,amountLabel,amount,save);
  form.addEventListener('submit',safeRun(async event => {
    event.preventDefault(); if (pending || detailStale) return;
    const match = /^(\d+)(?:[.,](\d{1,2}))?$/.exec(amount.value.trim());
    if (!match) { amount.reportValidity(); return; }
    const cents = Number(match[1])*100+Number((match[2] || '').padEnd(2,'0'));
    if (!Number.isSafeInteger(cents)) { message('Confira o valor do frete.'); return; }
    pending=true; stopPolling(); cancelList();
    const controls=[...document.querySelectorAll('#order-screen button, #order-screen input, #order-screen select')];
    const states=controls.map(node=>node.disabled); controls.forEach(node=>node.disabled=true);
    try {
      let fresh=await api(`/api/orders/${row.id}/freight`,{revision:row.revision,freight_cents:cents,classification:kind.value});
      if (acceptAfter && primaryAction(fresh)?.action === 'aceitar_pedido') {
        try { fresh=await api(`/api/orders/${row.id}`,{revision:fresh.revision,action:'aceitar_pedido'}); }
        catch(error) { fresh.photos=detailRow?.photos || []; renderDetail(fresh); message('Frete salvo, mas o pedido não foi aceito: '+error.message); return; }
      }
      fresh.photos=detailRow?.photos || []; renderDetail(fresh); message('');
      focusDetailAction();
    } catch(error) { message(error.message); if (csrf) kind.focus(); }
    finally { pending=false; controls.forEach((node,i)=>{if (!detailStale || !$('detail').contains(node)) node.disabled=states[i];}); schedulePoll(); }
  }));
  root.append(form);
}
function orderLink(row, className, hash = '') {
  const link = el('a',undefined,className);
  link.href = 'pedido.html?id=' + encodeURIComponent(row.id) + hash;
  link.addEventListener('click',event=>{
    if (pending) { event.preventDefault(); return; }
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    try { sessionStorage.setItem('tomcrm-pedidos-preview-return', JSON.stringify({id:row.id,at:Date.now()})); } catch {}
  });
  return link;
}
// Assunto da nota ("Cartão:", "Destinatário:", ...): a mais nova do mesmo assunto substitui as anteriores (08/12).
const NOTE_LABELS=new Set(['cartao','destinatario','endereco','data e horario','montagem','produto','pagamento','entrega']);
function noteLabel(text) {
  const match=/^\s*([^:\n]{2,40}):/.exec(text || '');
  if (!match) return null;
  const key=match[1].normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/\([^)]*\)/g,'').replace(/\s+/g,' ').trim();
  return NOTE_LABELS.has(key) ? key : null;
}
function supersededNote(row,note) {
  const label=note.kind==='change' && noteLabel(note.text);
  if (!label) return false;
  const notes=row.review_notes || [], index=notes.indexOf(note);
  return notes.some((other,i)=>i>index && other.kind==='change' && other.outcome!=='declined' && noteLabel(other.text)===label);
}
// Cartão (08/12): conferir uma alteração de cartão já grava Para, Mensagem e Assinatura no pedido,
// para a folha imprimir o cartão; versões anteriores do cartão são fechadas junto.
function isCardNote(note) {
  if (note?.kind!=='change') return false;
  if (noteLabel(note.text)==='cartao') return true;
  const text=note.text.normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase();
  return /cartao|cartinha|bilhet/.test(text) && !/credito|debito|link de pagamento|maquininha/.test(text);
}
function parseCardNote(text) {
  const out={};
  const quotes=[...(text || '').matchAll(/[“"]([^”"]{1,4000})[”"]/g)].map(m=>m[1].trim()).filter(Boolean);
  const msg=/Mensagem\s*:?\s*[“"]([^”"]+)[”"]/i.exec(text);
  if (msg) out.message=msg[1].trim(); else if (quotes.length) out.message=quotes[quotes.length-1];
  const to=/\bPara\s*:?\s+([^.;\n“"]{2,80})[.;\n]/.exec(text) || /destinat[aá]ri[oa]\s*:?\s+([A-ZÀ-Ý][^.;,\n“"]{1,60})/.exec(text);
  if (to) out.recipient=to[1].trim();
  const from=/\bAssina(?:m|do|da|tura)?(?:\s+por)?\s*:?\s+([^.;\n“"]{2,120})/i.exec(text) || /\bDe\s*:\s+([^.;\n“"]{2,120})/.exec(text);
  if (from) out.sender=from[1].trim();
  return out;
}
function cardReviewDialog(row,note) {
  return new Promise(resolve=>{
    const parsed=parseCardNote(note.text), req=row.request || {};
    const dialog=el('dialog',undefined,'order-action-dialog card-review-dialog');
    dialog.append(el('h2','Conferir cartão'),el('p',note.text,'card-review-note'));
    const form=el('form',undefined,'card-review-form');dialog.append(form);
    const field=(label,tag,value,limit)=>{const input=el(tag);if (tag==='textarea') input.rows=4;else input.type='text';input.maxLength=limit;input.value=value || '';labeledControl(form,label,input);return input;};
    const to=field('Para',  'input',   parsed.recipient ?? req.card_recipient,120);
    const msg=field('Mensagem','textarea',parsed.message ?? req.card_message,4000);
    const from=field('Assinatura','input',parsed.sender ?? req.card_sender,120);
    const others=(row.review_notes || []).filter(n=>n!==note && n.status==='pending' && isCardNote(n));
    const index=(row.review_notes || []).indexOf(note);
    const checks=others.map(other=>{
      const box=checkControl(form,'Fechar como versão anterior: '+(other.text.length>120 ? other.text.slice(0,117)+'…' : other.text));
      box.checked=(row.review_notes || []).indexOf(other)<index;return [other,box];
    });
    form.append(el('p','Confira o texto: é o que sai impresso no cartão.','muted'));
    const buttons=el('div',undefined,'card-review-buttons');form.append(buttons);
    const cancel=el('button','Cancelar','secondary');cancel.type='button';
    const only=el('button','Só conferir','secondary');only.type='button';
    const save=el('button','Salvar no cartão e conferir','tone-accept');save.type='submit';
    const feedback=el('p','','card-review-feedback');form.append(feedback);
    buttons.append(cancel,only,save);
    const finish=value=>{dialog.close();dialog.remove();resolve(value);};
    const close=()=>checks.filter(([,box])=>box.checked).map(([other])=>other);
    cancel.addEventListener('click',()=>finish(null));
    dialog.addEventListener('cancel',event=>{event.preventDefault();finish(null);});
    only.addEventListener('click',()=>finish({close:close(),changes:null}));
    form.addEventListener('submit',event=>{
      event.preventDefault();
      if (!msg.value.trim()) {feedback.textContent='Escreva a mensagem do cartão ou use “Só conferir”.';msg.focus();return;}
      const values={card_recipient:to.value.trim(),card_message:msg.value.trim(),card_sender:from.value.trim()};
      const changes=Object.fromEntries(Object.entries(values).filter(([key,value])=>(req[key] ?? '')!==value));
      finish({close:close(),changes});
    });
    document.body.append(dialog);dialog.showModal();msg.focus();
  });
}
async function confirmReview(row,note) {
  note ||= (row.review_notes || []).find(n=>n.status==='pending' && n.kind==='change' && !supersededNote(row,n))
    || (row.review_notes || []).find(n=>n.status==='pending' && n.kind==='change');
  if (!note || pending || detailStale) return;
  let older, changes=null;
  if (isCardNote(note) && !['concluido','cancelado'].includes(row.status)) {
    const choice=await cardReviewDialog(row,note);
    if (!choice) return;
    older=choice.close;changes=choice.changes;
  } else {
    const label=note.kind==='change' && noteLabel(note.text);
    older=label ? (row.review_notes || []).filter(n=>n!==note && n.status==='pending' && n.kind==='change' && noteLabel(n.text)===label) : [];
    const asks={change:'Confirmar a conferência desta alteração?\n\nO pedido não muda aqui: o que precisar, a equipe acerta direto com o cliente.',
                payment_receipt:'Confirmar a conferência deste comprovante?\n\nIsso não confirma o pagamento: use "Pagamento conferido" quando o crédito entrar.',
                aftercare:'Confirmar a conferência deste atendimento?'};
    if (!window.confirm(asks[note.kind] || 'Confirmar a conferência?')) return;
  }
  if (pending || detailStale) return;
  if (older.length) {
    // Fecha antes as versões anteriores do mesmo assunto, como substituídas.
    pending=true;stopPolling();cancelList();
    try {
      for (const old of older) row=await api(`/api/orders/${row.id}/reviews/${old.id}/resolve`,{revision:row.revision,outcome:'declined',decision:'Substituída pela versão mais nova.'});
    } finally { pending=false; }
  }
  const body=changes && Object.keys(changes).length ? {revision:row.revision,outcome:'approved',decision:'Cartão conferido e salvo no pedido.',changes,no_price_change:true}
    : note.kind==='change' ? {revision:row.revision,outcome:'approved',decision:'Conferido pela equipe; acertos feitos direto com o cliente.',confirm_only:true}
    : {revision:row.revision,outcome:'acknowledged',decision:'Conferido pela equipe.'};
  const done=body.changes ? 'Cartão salvo no pedido.' : 'Conferência registrada.';
  const path=`/api/orders/${row.id}/reviews/${note.id}/resolve`;
  if (isOrderPage) { await saveReviewAction(row,path,body); message(done); return; }
  pending=true;stopPolling();cancelList();
  try { await api(path,body); } finally { pending=false; }
  await loadList(); message(done);
}
function openReview() {
  // Abre a primeira conferência pendente (alteração primeiro) e leva o foco até ela.
  const root = $('detail');
  if (!root) return;
  const target = root.querySelector('.team-review.pending-change details.pending-review') || root.querySelector('details.pending-review') || root.querySelector('.team-review.pending-note');
  if (!target) return;
  if (target.tagName === 'DETAILS') target.open = true;
  target.scrollIntoView({block:'start', behavior:'smooth'});
  target.querySelector('select, button, input')?.focus({preventScroll:true});
}
function showFreight() {
  const form = $('freight-form');
  if (pending || detailStale || !form) return;
  form.hidden = false;
  form.scrollIntoView({block:'nearest'});
  $('freight-classification')?.focus();
}
$('back-orders')?.addEventListener('click',event=>{
  try { const saved=JSON.parse(sessionStorage.getItem('tomcrm-pedidos-preview-return') || 'null');
    if (saved?.id===orderPageId && Date.now()-saved.at<1800000) {event.preventDefault();sessionStorage.removeItem('tomcrm-pedidos-preview-return');history.back();}
  } catch {}
});
$('refresh-order')?.addEventListener('click',safeRun(()=>refreshOrder()));
function renderHistory() {
  const focused = document.activeElement?.closest('.history-row')?.dataset.id;
  const list = $('history-list'); list.replaceChildren();
  if (!historyRows.length) list.append(el('p','Nenhum pedido concluído hoje.','empty'));
  for (const row of historyRows) {
    const link = orderLink(row,'history-row'); link.dataset.id = row.id;
    const day = new Date(row.updated_at).toLocaleDateString('pt-BR',{timeZone:'America/Sao_Paulo',day:'2-digit',month:'2-digit'});
    link.append(el('span',day),el('span',`Pedido ${row.id.toUpperCase()}`,'history-label'),el('span','Concluído','history-status'),el('span',money(row.subtotal_cents+(row.freight_cents || 0)),'history-total'));
    list.append(link);
  }
  const count = $('history-count'); if (count) count.textContent = historyRows.length ? String(historyRows.length) : '';
  if (focused) (document.querySelector(`.history-row[data-id="${CSS.escape(focused)}"]`) || $('history-close') || $('daily-history')?.querySelector('summary'))?.focus({preventScroll:true});
}
if ($('daily-history')) {
  try { $('daily-history').open = localStorage.getItem('rj-history-open') === 'true'; } catch {}
  $('daily-history').addEventListener('toggle',() => { try { localStorage.setItem('rj-history-open',String($('daily-history').open)); } catch {} });
}
$('history-open')?.addEventListener('click',() => { const dialog = $('history-dialog'); if (dialog && !dialog.open) dialog.showModal(); });
$('history-dialog')?.addEventListener('click',event => { if (event.target === $('history-dialog')) $('history-dialog').close(); });
$('history-more').addEventListener('click',safeRun(() => loadList(false,false,true)));
const noticeLabels = {a_conferir:'A conferir',encaminhado_equipe:'Encaminhado à equipe',arquivado_sem_reenvio:'Arquivado sem reenvio'};
async function loadNotices() {
  const version = ++noticesGeneration;
  $('notices-feedback').textContent = 'Carregando…';
  $('notices-list').replaceChildren();
  try {
    const data = await api('/api/recovery-notices');
    if (version !== noticesGeneration || $('notices-view').hidden || !csrf) return;
    $('notices-feedback').textContent = data.stale ? 'Última leitura sem atualização recente. O registro ainda precisa de conferência; não reenviar.' : 'Conferência operacional. Nenhuma ação aqui reenvia ou confirma um pedido.';
    if (!data.notices.length) $('notices-list').append(el('p','Nenhum aviso de registro.'));
    for (const notice of data.notices) {
      const card = el('section',undefined,'recovery-notice');
      card.append(el('strong',noticeLabels[notice.operation.state]),el('p',date(notice.created_at*1000)),el('p','Resultado do registro não confirmado.'));
      if (notice.operation.changed_since_disposition) card.append(el('p','Aviso atualizado. Conferir novamente.'));
      const actions = el('div',undefined,'notice-actions');
      const choices = notice.operation.state === 'arquivado_sem_reenvio' ? [['a_conferir','Reabrir conferência']] : notice.operation.state === 'encaminhado_equipe' ? [['arquivado_sem_reenvio','Arquivar sem reenviar']] : [['encaminhado_equipe','Registrar encaminhamento'],['arquivado_sem_reenvio','Arquivar sem reenviar']];
      for (const [state,label] of choices) {
        const button=el('button',label,'secondary'); button.type='button';
        button.addEventListener('click',async()=>{
          if (settingsPending) return;
          settingsPending=true;
          const controls=[...$('settings-dialog').querySelectorAll('button')]; controls.forEach(node=>node.disabled=true);
          try {
            await api('/api/recovery-notices/'+notice.handle+'/resolution',{created_at:notice.created_at,expected_revision:notice.operation.revision,state,notice_status:notice.status,notice_updated_at:notice.updated_at});
            if (csrf && !$('notices-view').hidden) await loadNotices();
          } catch(error) { if (csrf) $('notices-feedback').textContent='Não foi possível registrar. Reabra os avisos para conferir o estado atual.'; }
          finally { settingsPending=false; controls.forEach(node=>node.disabled=false); if (csrf) $('settings-back').focus(); }
        });
        actions.append(button);
      }
      card.append(actions); $('notices-list').append(card);
    }
    if (data.overflow_count) $('notices-list').append(el('p','Há mais avisos pendentes de conferência.'));
  } catch(error) { if (version===noticesGeneration && csrf) $('notices-feedback').textContent='Avisos indisponíveis. Nenhum pedido foi reenviado.'; }
}
function settingsView(view = 'menu') {
  noticesGeneration++;
  $('notices-view').hidden = view !== 'notices'; $('notices-list').replaceChildren();
  $('settings-menu').hidden = view !== 'menu';
  $('reports-view').hidden = view !== 'reports'; $('settings-back').hidden = view === 'menu';
  $('settings-title').textContent = view === 'notices' ? 'Avisos' : view === 'reports' ? 'Relatórios' : 'Configurações';
  $(view === 'notices' ? 'settings-back' : view === 'reports' ? 'report-kind' : 'open-reports').focus();
}
function reportPeriod() {
  const monthly = $('report-kind').value === 'monthly';
  const today = new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Sao_Paulo'}).format(new Date());
  $('report-period').type = monthly ? 'month' : 'date';
  $('report-period').min = monthly ? '2000-01' : '2000-01-01';
  $('report-period').max = monthly ? '2100-12' : '2100-12-31';
  $('report-period').value = monthly ? today.slice(0,7) : today;
  document.querySelector('label[for="report-period"]').textContent = monthly ? 'Mês' : 'Dia';
}
$('open-notices').addEventListener('click',()=>{settingsView('notices');loadNotices();});
$('open-reports').addEventListener('click',()=>{settingsView('reports');reportPeriod();});
$('settings-back').addEventListener('click',()=>{if (!settingsPending) settingsView();});
$('report-kind').addEventListener('change',reportPeriod);
$('settings').addEventListener('click',() => { if (!pending) { settingsView(); $('settings-dialog').showModal(); $('open-reports').focus(); } });
$('close-settings').addEventListener('click',() => { if (!settingsPending) $('settings-dialog').close(); });
$('settings-dialog').addEventListener('cancel',event => { if (settingsPending) event.preventDefault(); });
$('settings-dialog').addEventListener('close',() => { settingsView(); if (csrf) $('settings').focus(); });
$("status-filter").addEventListener("change",safeRun(() => loadList()));
$("load-more").addEventListener("click",safeRun(() => loadList(true)));
document.addEventListener("visibilitychange",() => {
  stopPolling(); if (document.hidden) cancelList(); else if (csrf) void poll();
});
window.addEventListener("pagehide",() => { stopPolling(); cancelList(); });
window.addEventListener("pageshow",event => {
  if (isOrderPage && event.persisted && csrf) {
    $("workspace").hidden=true;
    void api('/api/session').then(data=>{csrf=data.csrf;showWorkspace();return refreshOrder();}).catch(()=>showPreviewError());
  } else if (csrf && event.persisted) void poll();
  else if (csrf) schedulePoll();
});
(async () => { try {
  const initial=$('initial-order');
  if (isOrderPage && initial) {
    const { order: row } = await api('/api/orders/' + encodeURIComponent(orderPageId));
    csrf = 'preview'; document.querySelector('.page-heading h1').textContent = 'Pedido ' + row.id;
    if (!csrf) throw Error('Session missing');
    showWorkspace();renderDetail(row);
    if (location.hash === "#impressao") requestAnimationFrame(() => window.print());
    if (location.hash==='#freight') showFreight();
    if (location.hash==='#conferencia') requestAnimationFrame(openReview);
  } else { const data=await api('/api/session');csrf=data.csrf;showWorkspace();await loadList(); }
} catch { showPreviewError(); } })();

const clock = s => new Date(s*1000).toLocaleTimeString("pt-BR", {timeZone:"America/Sao_Paulo",hour:"2-digit",minute:"2-digit"});
let humanBusy = false;
const humanKinds = {
  handoff: {cls:"sticker-handoff", tag:"🔔 Aguardando a equipe"},
  callback: {cls:"sticker-callback", tag:"📞 Retornar ao cliente"},
  human: {cls:"sticker-human", tag:"💬 Equipe atendendo"},
  anti_loop: {cls:"sticker-loop", tag:"🤖 Pausa automática"}
};
const dayHour = s => new Date(s*1000).toLocaleString("pt-BR", {timeZone:"America/Sao_Paulo",weekday:"short",day:"2-digit",month:"2-digit",hour:"2-digit",minute:"2-digit"});
const humanSubject = item => ["handoff","callback"].includes(item.reason) ? (item.note || "Cliente pediu ajuda da equipe")
  : item.reason === "anti_loop" ? "Muitas mensagens seguidas ou repetidas (possível robô)"
  : "A equipe respondeu pelo WhatsApp";
async function resumeHuman(item, button) {
  button.disabled = true;
  try {
    await api("/api/human/resume", {buyer: item.buyer});
    message(item.reason === "callback" ? `Retorno para ${item.name || item.phone} marcado como feito.` : `Agente retomado para ${item.name || item.phone}. O agente responde as próximas mensagens.`);
    if ($("human-dialog")?.open) $("human-dialog").close();
  } finally { button.disabled = false; await loadHuman(); }
}
function showHumanDetail(item) {
  const dialog = $("human-dialog"), kind = humanKinds[item.reason] || humanKinds.human;
  $("human-dialog-tag").textContent = kind.tag;
  $("human-dialog-title").textContent = item.name || item.phone;
  const body = $("human-dialog-body"); body.replaceChildren();
  if (item.name && item.phone) body.append(el("p", item.phone, "muted"));
  body.append(el("p", humanSubject(item), "human-dialog-subject"));
  const facts = el("dl", undefined, "human-facts");
  const fact = (k, v) => facts.append(el("dt", k), el("dd", v));
  if (item.reason === "callback") {
    fact("Pediu a equipe", dayHour(item.last_human_at));
    if (item.open_at) fact("Retornar a partir de", dayHour(item.open_at));
  } else {
    fact(item.reason === "handoff" ? "Chamou a equipe" : item.reason === "anti_loop" ? "Pausada" : "Equipe respondeu", `às ${clock(item.last_human_at)}`);
    fact("Agente volta automaticamente", `às ${clock(item.resume_at)}${item.reason === "handoff" ? ", se a equipe não assumir antes" : ""}`);
  }
  body.append(facts);
  body.append(el("p", item.reason === "callback"
    ? "O cliente pediu a equipe com a loja fechada. O agente avisou que a equipe entra em contato quando a loja abrir e continua atendendo. Fale com o cliente pelo WhatsApp da loja e toque em Já retornei."
    : item.reason === "handoff"
    ? "O agente está pausado para este cliente. Responda pelo WhatsApp da loja; quando terminar, toque em Retomar IA."
    : "Enquanto a equipe conversa, o agente não responde este cliente. Toque em Retomar IA para o agente voltar agora.", "muted human-dialog-help"));
  const resume = $("human-dialog-resume");
  resume.textContent = item.reason === "callback" ? "Já retornei" : "Retomar IA";
  resume.onclick = safeRun(() => resumeHuman(item, resume));
  dialog.showModal();
}
async function loadHuman() {
  if (isOrderPage || !csrf || !$("human-paused") || humanBusy) return;
  humanBusy = true;
  try {
    const data = await api("/api/human");
    const list = $("human-list"); list.replaceChildren();
    const paused = Array.isArray(data.paused) ? data.paused : [];
    const order = {handoff:0, callback:1, human:2, anti_loop:3};
    paused.sort((a, b) => (order[a.reason] ?? 2) - (order[b.reason] ?? 2) || b.last_human_at - a.last_human_at);
    if (data.idle_seconds) $("human-hint").textContent = `Agente pausado para estes clientes. Volta automaticamente ${Math.round(data.idle_seconds/60)} min depois da última resposta da equipe.`;
    for (const item of paused) {
      const kind = humanKinds[item.reason] || humanKinds.human;
      const card = el("article", undefined, `sticker ${kind.cls}`);
      const open = el("button", undefined, "sticker-open");
      open.type = "button";
      open.setAttribute("aria-label", `Ver detalhes de ${item.name || item.phone}`);
      open.append(el("span", kind.tag, "sticker-tag"), el("strong", item.name || item.phone, "sticker-who"),
                  el("span", humanSubject(item), "sticker-subject"), el("small", item.reason === "callback" && item.open_at ? `pediu ${dayHour(item.last_human_at)} · retornar ${dayHour(item.open_at)}` : `desde ${clock(item.last_human_at)}`, "sticker-time"));
      open.addEventListener("click", () => showHumanDetail(item));
      const button = el("button", item.reason === "callback" ? "Já retornei" : "Retomar IA", "sticker-resume");
      button.type = "button";
      button.addEventListener("click", safeRun(() => resumeHuman(item, button)));
      card.append(open, button); list.append(card);
    }
    $("human-paused").hidden = paused.length === 0;
    const waiting = paused.filter(item => ["handoff","callback"].includes(item.reason)).length;
    $("human-title").textContent = waiting ? `${waiting} cliente${waiting === 1 ? "" : "s"} aguardando a equipe` : "Atendimento humano em andamento";
    $("human-count").textContent = paused.length > waiting ? `${paused.length} aviso${paused.length === 1 ? "" : "s"}` : "";
  } catch (error) { if (error.name !== "AbortError") $("human-paused").hidden = $("human-list").childElementCount === 0; }
  finally { humanBusy = false; }
}

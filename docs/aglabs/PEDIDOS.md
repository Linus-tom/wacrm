# Pedidos no Tom CRM

## O que este módulo entrega

Fila de pedidos, filtro por etapa, histórico de hoje, detalhe e navegação pedido ↔ conversa. O painel acompanha o tema do CRM; os stickers amarelo e verde indicam que a equipe foi chamada ou está atendendo. Ao abrir o aviso, o operador vai à conversa e o CRM marca o aviso como lido, sem registrar tomada de atendimento.

O módulo não edita a fonte de pedidos, não assume nem retoma a IA, não envia mensagens e não cadastra números de WhatsApp. O Tom consulta a mesma projeção, sem enviar pedidos ao provedor de IA e sem criar ações. Exemplos: `/pedidos`, `Quais pedidos estão em produção?`, `/pedido ABC-123`, `Histórico de pedidos de hoje` e `Pedidos desta conversa`. Esta última exige uma conversa aberta no CRM.

As consultas de contagem do Tom verificam o total de registros no banco. Se a
resposta estiver limitada, o Tom informa que a consulta está incompleta e não
apresenta a soma da amostra como total do período.

## Habilitar e desabilitar

- `TOMCRM_ORDERS_ENABLED=1` é um interruptor de servidor, lido no runtime, desligado por padrão. Não é `NEXT_PUBLIC_` e não provisiona ninguém. Propague à configuração do processo web e reinicie o processo ao mudar a variável.
- `aglabs_account_modules(account_id, module_key='orders')` é a concessão da empresa. Deve ser alterada apenas pela operação interna, por ID da empresa validado. Cadastro, plano de IA e administradores do cliente não concedem esse acesso automaticamente. A concessão também é exigida pelo banco em leituras diretas.
- A partir de `agent`, após login no CRM. `viewer`, empresas sem concessão e visitantes não têm acesso. A tela e o detalhe não têm cache compartilhado. A fila em primeiro plano atualiza a cada 30–35 s e também tem Atualizar. Telas já abertas podem manter o último conteúdo até a próxima requisição; revogação não apaga dados já visualizados.
- O interruptor de app sozinho apenas retira a UI e a consulta no Tom. Para suspender uma empresa no banco, pare a importação dela e revogue a sua concessão. Isso fecha tanto a Data API quanto os avisos de transferência para a empresa sem apagar o histórico. Uma reativação deve vir depois de reconciliar o estado no integrador.

```sql
-- Operação interna após validar o ID e a janela do cliente.
INSERT INTO public.aglabs_account_modules (account_id, module_key)
VALUES ('<uuid-da-empresa>'::uuid, 'orders') ON CONFLICT DO NOTHING;

-- Rollback pontual; não apagar tabelas nem dados.
DELETE FROM public.aglabs_account_modules
WHERE account_id = '<uuid-da-empresa>'::uuid AND module_key = 'orders';
```

## Contrato para a próxima integração

O CRM guarda uma projeção, não o sistema oficial de pedidos. **Não há webhook público de ingestão**. O próximo conector deve autenticar a fonte usando credencial própria, com empresa e canal fixados na configuração do lado servidor, sem dar a serviço externo a chave global do Supabase. O componente interno é que chama as RPCs de ingestão. Nunca confiar em `account_id`, destinatário ou conversa informados por um chamador público.

| RPC interna | Identidade / ordenação | Comportamento |
| --- | --- | --- |
| `aglabs_apply_order_snapshot` | `account_id` + `reference`; revisão crescente por pedido | Recebe o estado completo. `true` aplicou; `false` duplicado/atrasado. Referência estável: 3–64 caracteres `A–Z`, `0–9`, `_`, `-`. Uma empresa não herda referências de outra. |
| `aglabs_apply_order_handoff` | `account_id` + `conversation_id`; revisão crescente **por conversa, inclusive entre chamados**; UUID `request_id` estável e não reutilizável | `called` exige o operador elegível e produz o aviso na mesma transação. `claimed` fica verde; `closed` retira o sticker da fila, preserva o aviso e não pode voltar a `called` para o mesmo chamado. Um novo chamado usa outro UUID. Duplicatas e eventos atrasados não sobrescrevem revisões novas. |

- O conector é responsável por verificar a empresa e o canal selecionados e resolver a associação a uma conversa exata no CRM. Não adivinhar pelo nome do cliente ou pela última conversa. Pedido sem vínculo chega com `conversation_id = NULL`; vincule numa nova revisão quando a associação for conhecida. O banco não aceita vínculo entre empresas. Excluir uma conversa desvincula o pedido e remove os estados de atendimento do fio.
- Enviar somente o resumo operacional. Não copiar histórico de mensagens, cartão, endereço, telefone, documento, credenciais ou conteúdo integral de notas. Nome de exibição, resumo, entrega/retirada e valor são opcionais. Nesta versão, valor é em centavos de BRL, `amount_cents` e `currency` vêm juntos. Se nenhum valor confiável estiver disponível, deixe ambos nulos. Defina a política de retenção e descarte com o cliente antes de importar dados pessoais.
- Etapas: `recebido`, `pagamento_pendente`, `confirmado`, `em_producao`, `pronto`, `saiu_para_entrega`, `concluido`, `cancelado`. Ordem sem etapa mapeada é erro do conector, não deve aparecer como pedido novo. `placed_at`, `source_updated_at` e `finalized_at` são instantes com fuso; `finalized_at` é obrigatório apenas para estados terminais e define a entrada no histórico São Paulo. Revisões são inteiros de 1 a `9007199254740991`, não são relógio da máquina. Não recomputar a revisão nem o UUID numa retentativa.
- Envie um evento por transação; retentativas do mesmo chamado são serializadas no banco. Um evento `called` notifica um único destinatário. A lista de pessoal elegível e a regra de encaminhamento são do conector interno. Se a origem ou a resolução estiver indisponível, não mandar para outra empresa nem inventar um verde: reter o evento, repetir com o mesmo identificador, e alertar a operação. Monitorar atraso da última importação, erros por código e fila de reprocessamento sem colocar PII nos logs. A tela não acompanha o estado da Jasmim por conta própria.

## Checklist de publicação

1. Validar a versão completa do app, incluindo as correções já implantadas que ainda aguardam merge. Gate: CI do GitHub verde; replay limpo das migrações e pgTAP. Conferir o plano da migração e se nenhuma das versões dessa entrega está registrada por aplicação fora do fluxo.
2. Conferir a versão do Postgres no destino e a política de backup/restauração. A migração 9025 cria uma restrição de unicidade em `conversations`; ela precisa de lock breve e tem `lock_timeout`. Não aumentar o timeout nem repetir durante tráfego se houver disputa: verificar sessão/volume, testar em réplica adequada e programar janela. As migrações não fazem backfill de empresas nem importam dados.
3. Aplicar as migrações primeiro, com o app atual e o módulo desligado, conforme `FLUXO.md` (`--include-all` apenas depois de conferir a lista esperada). Publicar a imagem validada ainda com a flag desligada. Conferir login, caixa de entrada, atribuição normal, ausência de Pedidos, aprovação de convites e saúde do worker; não reconectar WhatsApp.
4. Só em rodada separada: homologar o adaptador específico, concessão de uma empresa de teste e os sinais de atraso/replay. No primeiro cliente, alinhar janela e validar com contato autorizado. Não misturar liberação da UI com integração ou mudança de agente.
5. Se algo falhar, parar importação, revogar a concessão das empresas afetadas, desligar a flag e, se necessário, reverter só a imagem do app. Manter migrações/tabelas até definir recuperação; nunca descartar a projeção como parte do rollback de imagem.

Para repetir o banco em uma instalação descartável: `supabase db reset --local --no-seed` e `supabase test db --local supabase/tests`. A suíte usa somente empresas fictícias.

# Prévia interna de Pedidos

A prévia preserva a organização visual do painel operacional e acompanha o tema do Tom CRM. A rota `/pedidos-piloto`, a aba e os arquivos do painel compartilham a mesma regra: sessão do Tom CRM, perfil operador ou superior e concessão `orders` na tabela `aglabs_account_modules`. A prévia também exige `NODE_ENV=development` e `TOMCRM_PEDIDOS_PILOTO=1`; nunca abre em produção. Nenhum plano ou cadastro novo recebe a concessão automaticamente.

Em um banco **isolado**, provisionar a empresa fictícia como operador do banco (não como dono da conta no CRM):

```sql
INSERT INTO public.aglabs_account_modules (account_id, module_key)
VALUES ('<uuid-da-empresa-fictícia>', 'orders') ON CONFLICT DO NOTHING;
```

Remover essa linha revoga a concessão. Na próxima recarga a aba some; a página e os arquivos voltam a negar acesso sem reiniciar a aplicação. A concessão nunca é transferida por convite para outra empresa. A página usa somente pedidos fictícios em memória e bloqueia ações de escrita.

## Handoff de homologação

O contrato interno `aglabs_record_agent_handoff(account, conversation, recipient, event)` usa uma conversa do próprio CRM e grava um aviso para um operador da empresa habilitada. O UUID do evento é estável nas repetições; apenas a primeira chamada válida cria notificação enquanto a notificação original existir. A função não recebe número nem conteúdo de mensagem e não atribui conversa ou dispara WhatsApp. Pode ser chamada por `service_role`, não pela UI de clientes. Não há webhook ou integração com a Jasmim nesta etapa.

Para testar, use contas, operadores, conversas e eventos fictícios. A notificação leva à conversa real **do ambiente de teste**; os stickers e pedidos da prévia continuam fictícios. A leitura de pedidos e a projeção dos estados de handoff para stickers são etapas posteriores.

Verificação do contrato: depois de aplicar as migrações **no banco local**, rode `supabase test db --local supabase/tests/aglabs_pedidos.test.sql`. A suíte cria e reverte as empresas e eventos fictícios em uma transação.

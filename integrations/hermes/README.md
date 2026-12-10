# Plugin do Tom CRM para o Hermes

`tomcrm-agenda/` é o plugin que o perfil de atendimento do Hermes (Bia) usa
para chamar as ferramentas do CRM. É um cliente fino do servidor MCP do CRM
(`/api/aglabs/mcp`): regras, expediente, antecedência e o cliente da conversa
ficam no CRM; o agente nunca recebe chave do Google nem acesso ao banco.

- Configuração no `.env` do perfil: `TOMCRM_MCP_URL` e `TOMCRM_MCP_KEY`
  (chave emitida por `scripts/aglabs/attendant-connect.mjs --new-tools-key`).
- No `config.yaml` do perfil: `plugins.enabled` inclui `tomcrm-agenda` e
  `platform_toolsets.api_server: [tomcrm_agenda]`.
- `tools.json` e `plugin.yaml` precisam listar as mesmas ferramentas que o CRM
  serve; o teste `src/aglabs/attendant/hermes-plugin.test.ts` falha quando
  divergem.

Instalação: copiar a pasta para `profiles/<perfil>/plugins/` e reiniciar o
gateway do perfil. Um módulo novo (ex.: Pedidos) entra aqui com as
ferramentas dele e o mesmo processo (docs/aglabs/MODULOS.md).

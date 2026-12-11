# Atendente personalizado pela AG LABS

Algumas empresas têm um atendente feito pela AG LABS (Bia na clínica, Jasmim na loja) no lugar do atendente nativo.

## Quem faz o quê
- **Tom CRM:** WhatsApp (número conectado no CRM), conversas, contatos, Agenda e demais módulos. Chama o agente a cada mensagem e executa as ferramentas que o agente pede.
- **Agente (Hermes, na AG LABS):** comportamento, manual, conhecimento e tom. Não fica com o número de WhatsApp.
- **Tom (assistente do CRM):** continua usando a IA que a empresa conecta em `ai_configs`; não depende do agente.

## Como a empresa vê
Em **Agente**: nome e avatar (só o avatar é editável), pausar/retomar e **Testar como cliente**. O teste usa o mesmo contexto do WhatsApp; agendamentos feitos ali são reais e ficam no contato "Cliente de teste".

## Configuração (só AG LABS)
Tabela `aglabs_attendants` (migração 9030), lida só pelo servidor. Para conectar ou atualizar:

```sh
docker exec -i -e AGENT_KEY=<chave do endpoint do agente> <app> node - \
  < scripts/aglabs/attendant-connect.mjs \
  --account <empresa> --name Bia --url https://<agente>/v1 --model atendimento \
  --modules agenda --notice-hours 24 --new-tools-key
```

As ferramentas do agente seguem os módulos da empresa ([MODULOS.md](./MODULOS.md)); `--modules agenda` é um atalho que concede o módulo, como `modules.mjs --enable agenda`.

`--new-tools-key` emite a chave das ferramentas (`TOMCRM_MCP_KEY`, escopo `aglabs:attendant`, revogando a anterior) para o `.env` do agente. `AGENT_KEY` só é necessária na primeira conexão ou para trocar a chave.

No Hermes, o perfil do atendente usa o plugin `tomcrm-agenda` (código em [integrations/hermes](../../integrations/hermes/README.md)) com `TOMCRM_MCP_URL` (`https://<crm>/api/aglabs/mcp`) e `TOMCRM_MCP_KEY`, e `platform_toolsets.api_server: [tomcrm_agenda]`.

## Regras
- A Agenda só oferece e marca horários do expediente, com a antecedência e o horizonte configurados, e só para o cliente da conversa (referência assinada).
- Passar para a equipe: o agente termina a resposta com `[[HANDOFF]]`; a conversa pausa para ele e a equipe recebe notificação.
- Voltar para o agente: na conversa, **Retomar IA** (o aviso aparece também com agente gerenciado). Ao **encerrar** a conversa, ela volta sozinha para o agente: a próxima mensagem do cliente é atendida por ele (migração 9034). Com responsável humano na conversa, o agente não responde.
- Pausado, ninguém responde no lugar dele.

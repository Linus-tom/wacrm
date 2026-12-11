# Atendente personalizado pela AG LABS

Algumas empresas têm um atendente feito pela AG LABS (Bia na clínica, Jasmim na loja) no lugar do atendente nativo.

## Quem faz o quê
- **Tom CRM:** WhatsApp (número conectado no CRM), conversas, contatos, Agenda e demais módulos. Chama o agente a cada mensagem e executa as ferramentas que o agente pede.
- **Agente (Hermes, na AG LABS):** comportamento, manual, conhecimento e tom. Não fica com o número de WhatsApp.
- **Tom (assistente do CRM):** continua usando a IA que a empresa conecta em `ai_configs`; não depende do agente.

## Como a empresa vê
Em **Agente**: nome e avatar (só o avatar é editável), pausar/retomar, **Transferências** (engrenagem: quando lembrar a equipe e quando o agente retoma sozinho) e **Testar como cliente**. O teste usa o mesmo contexto do WhatsApp; agendamentos feitos ali são reais e ficam no contato "Cliente de teste".

Na conversa, o botão **Assumir** / **Retomar IA** fica no topo, ao lado de status e responsável; a explicação aparece ao passar o mouse.

No Modo Avançado, **Agentes de IA** continua valendo para o Tom e as sugestões de resposta (conexão de IA, "Sobre a empresa", base de conhecimento). Com agente gerenciado, "Responder automaticamente" fica desligado e travado, com aviso: quem responde é o agente.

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
- Voltar para o agente: na conversa, **Retomar IA**. Ao **encerrar** a conversa, ela volta sozinha para o agente (migração 9034). Com responsável humano na conversa, o agente não responde.
- Retomada automática (migração 9035, `auto_resume_minutes`, padrão 60, 0 desliga): se o cliente escreve e ninguém da equipe mandou mensagem na conversa nesse tempo desde a pausa, o agente retoma. Vale para transferência e para **Assumir**.
- Lembrete (`handoff_reminder_minutes`, padrão 15, 0 desliga): transferência sem resposta da equipe gera uma nova notificação, uma vez (`/api/aglabs/attendant/cron`, no agendador de 1 minuto).
- Contexto ao voltar: o agente recebe as mensagens que a equipe mandou desde a última resposta dele (até 6) e o nome da empresa do cadastro, para não perguntar de novo o que já foi combinado.
- Automação que responde mensagens (gatilho "mensagem recebida" ou "palavra-chave") ativa faz o agente ficar quieto, como no upstream; a página do Agente avisa qual é.
- "Digitando…": o cliente vê enquanto o agente gera a resposta e enquanto alguém da equipe digita no CRM (Evolution e Meta).
- Pausado, ninguém responde no lugar dele.

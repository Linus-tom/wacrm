# Tom CRM — deploy de produção

Projeto Compose `tomcrm-prod`, origem `127.0.0.1:3410`. Nenhum banco local, socket Docker ou porta pública nos containers.

1. Confirme o commit da release, a arquitetura do host e a referência Supabase exclusiva de produção. Valide migrações, configuração de e-mail e backups (incluindo arquivos do Storage e chave de criptografia). Não copie dados de teste.
2. Build a partir do checkout limpo do commit aprovado (`docker build -t tomcrm-prod:<sha-completo> ... .`); preferencialmente em um runner separado para não disputar CPU com o ambiente. Passe só os argumentos públicos `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `NEXT_PUBLIC_SITE_URL`, `NEXT_PUBLIC_APP_LOCALE=pt-BR`. Não sobrescreva tag de release. Nenhum segredo faz parte da imagem.
3. O administrador instala `compose.yaml` e `cron.mjs` em `/opt/tomcrm-prod` e `tomcrm-prod.service` em `/etc/systemd/system/`. Deixe esses caminhos sob controle de `root`, sem escrita por outros usuários. Crie os arquivos abaixo em `/opt/tomcrm-prod`, modo `0600`, separados do Git:
   - `.env`: `TOMCRM_IMAGE=tomcrm-prod:<sha-completo>`.
   - `app.env`: os quatro valores públicos do build e `SUPABASE_SERVICE_ROLE_KEY`, `ENCRYPTION_KEY`, `META_APP_SECRET`, `AUTOMATION_CRON_SECRET`. Chaves de criptografia e cron separadas, 32 bytes em hex. Para QR, acrescente `EVOLUTION_API_URL`, `EVOLUTION_API_KEY` e, se necessário, `EVOLUTION_WEBHOOK_BASE_URL` somente no piloto.
   - `cron.env`: apenas o mesmo `AUTOMATION_CRON_SECRET`. Confirme as três rotas internamente; só então habilite `COMPOSE_PROFILES=scheduler` em `.env` e reaplique a unit.
4. Valide `docker compose --env-file .env -f compose.yaml config -q` no diretório do app (não imprima o YAML expandido). Recarregue as units, habilite e inicie `tomcrm-prod.service`. Verifique `curl -fsS http://127.0.0.1:3410/login -o /dev/null`.
5. Só após login local: adicione rota exclusiva do domínio para `http://127.0.0.1:3410` no proxy/túnel existente. Faça backup, valide a configuração e repita o teste HTTPS do CRM e dos domínios existentes. Não desbloqueie inscrição pública antes das verificações.
6. Valide duas contas isoladas, SMTP, recuperação e comportamento de sessão. Depois, pareie um número de piloto exclusivo e confira ida/volta do WhatsApp e agendamento. Não ligue envio/fechamento automáticos do Tom enquanto a validação do alvo inferido estiver pendente.

## Operação e rollback

O administrador aprova e instala a release. É possível delegar `start`, `stop` e `restart` exclusivos da unit, sem dar acesso ao grupo Docker. Não permita que o operador altere arquivos consumidos por essa unit executada como root.

Retorne o `TOMCRM_IMAGE` à release anterior compatível com o schema, reinicie só o Tom CRM e confira login local e HTTPS. Não reverta o banco automaticamente nem troque `ENCRYPTION_KEY` no rollback. Se o problema for publicação, reverta exclusivamente a regra/DNS do CRM.
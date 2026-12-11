# Agenda (módulo em desenvolvimento)

## Primeira fatia: agenda interna, sem ativação

- Cada profissional é um recurso de uma empresa. A interface deve abrir na única
  profissional ativa, sem seletor. Tendo mais de uma, mostra o seletor e calcula
  os horários por profissional. Nenhuma preferência de horário da empresa é
  inferida automaticamente.
- `availableSlots` calcula horários livres usando duração, grade, janelas de
  trabalho e bloqueios. Todos os intervalos são `[início, fim)`. A camada de
  aplicação ainda deverá converter o expediente no fuso IANA da profissional em
  instantes UTC, com regras explícitas para mudanças de fuso. Uma consulta de
  disponibilidade não é uma garantia de reserva.
- O Postgres rejeita sobreposição de reservas ativas para a mesma profissional e
  empresa, incluindo requisições simultâneas. A chave de solicitação é por empresa;
  reapresentar a mesma solicitação recupera a reserva, e mudar o intervalo ou a
  profissional usando a mesma chave é erro. A migração não cria registros de
  clientes, tela, credenciais, integração nem gatilhos de atendimento. Aceitar
  um convite para outra conta não pode apagar a Agenda da conta atual.
- A operação interna faz somente o armazenamento atômico. **Não deve ser exposta
  diretamente ao navegador ou ao Hermes.** O serviço de agendamento ainda deve
  resolver a empresa pela sessão/conector, checar perfil e habilitação, validar
  expediente e bloqueios e auditar as alterações. Sem o serviço não há fluxo de
  agendamento, remarcação nem cancelamento para usuários.

## Sequência para o piloto

1. **Agenda no CRM:** vista semanal e dia, horários/bloqueios por profissional e
   indicador de fonte. Habilitação por empresa, desligada por padrão. Testar
   permissões, revogação e ausência de exposição entre empresas.
2. **Conector Google opcional:** conta de teste, agenda escolhida pelo admin,
   OAuth com escopo mínimo, sem importar histórico. Começar consultando apenas
   horários ocupados. Antes de escrever, escolher uma fonte oficial por agenda.
   `freeBusy` e escrita no Google não são atômicos; gravações no CRM e alterações
   manuais independentes no Google podem conflitar. Só habilitar gravação automática
   depois de definir um único caminho de escrita para os agendamentos do piloto,
   revalidação e tratamento de divergências, quedas e reenvios. Nenhuma confirmação
   ao cliente se a fonte oficial não confirmar a gravação.
3. **Atendente externo:** dar acesso às operações específicas por empresa/canal,
   inicialmente consultar, depois reservar, remarcar e cancelar. Token e acesso ao
   banco/Google ficam no servidor. Testes com dois pedidos para o mesmo horário,
   indisponibilidade, revogação e transferência humana. Usar contatos fictícios;
   não copiar dados clínicos ou histórico para este piloto.

Sem deploy, mudança de canal, alteração de outro módulo ou migração de agenda nesta etapa.

## Testes locais

```bash
npm test -- src/aglabs/agenda
supabase db start
supabase test db --local supabase/tests/aglabs_agenda_core.test.sql
```

Use apenas um banco de desenvolvimento descartável. Os dados do pgTAP são
fictícios e o teste desfaz a transação no final.

## Segunda fatia: semana e expediente por profissional

- Em homologação, habilite `TOMCRM_AGENDA_ENABLED=1` no servidor e provisione
  uma profissional ativa somente na empresa de teste. Com a flag desligada ou
  sem profissional ativa, não há acesso aos dados pela API ou pelo menu.
  Operadores leem o calendário e admins podem salvar o expediente. Nenhuma
  conta ou profissional é criada pela migração. Não ativar em produção.
- **Tom CRM é a fonte das regras de horário:** fuso IANA, turnos semanais,
  pausas (turnos separados), duração padrão e grade. Dia sem turno é fechado;
  expediente não configurado não equivale a disponibilidade. Não altere nem
  cancele reservas quando o expediente muda. A tela exibe os ocupados no fuso
  da profissional e não oferece gravação de reservas nesta fase.
- A Bia mantém no Hermes a forma de conversar, as orientações de atendimento
  aprovadas e procedimentos da clínica. Conversas de treinamento não são
  fonte oficial de expediente. Confirme com a Dra. Gabrielle o expediente,
  as durações por tipo, feriados/bloqueios e se já usa Google Agenda. Não copiar
  histórico, notas clínicas ou gravações para configurar o conector.
- Próxima integração: consulta somente leitura por credencial dedicada e
  revogável, vinculada no servidor à empresa/profissional da Bia. Não aceitar
  um `account_id` escolhido pelo agente e não expor a chave administrativa.
  A resposta traz apenas horários, não nomes nem eventos de terceiros. Testar
  expediente, data fechada, indisponibilidade e transferência humana com dados
  fictícios. Até o serviço transacional fazer as verificações, a Bia não promete
  reserva, mesmo se tiver encontrado horário. Bloqueios avulsos, durações por
  procedimento, conector Google, reserva/remarcação e ferramenta Hermes ainda
  não estão nesta entrega.

## Terceira fatia: agendamentos e Google Agenda (bidirecional)

- **Agendar no CRM:** operadores criam, remarcam, editam e cancelam agendamentos
  pela Agenda (painel lateral). Contato opcional da mesma empresa, título e
  observações. A gravação continua atômica (`aglabs_agenda_book_internal` /
  `aglabs_agenda_update_internal`, migração 9029): dois agendamentos não ocupam o
  mesmo horário da mesma profissional.
- **Google Agenda por profissional:** um administrador conecta a conta Google no
  painel “Google Agenda” e escolhe a agenda (somente agendas com permissão de
  escrita). OAuth com `calendar.events` e `calendar.calendarlist.readonly`,
  estado assinado e ligado à empresa, usuário, profissional e navegador. Tokens
  ficam cifrados (`ENCRYPTION_KEY`) em `aglabs_agenda_google_connections`, só
  acessível pelo servidor.
- **CRM → Google:** cada alteração marca a reserva como `pending` (fila na própria
  tabela) e é enviada logo após a resposta e pelo cron. O evento criado pelo CRM
  tem ID determinístico (sem duplicar em reenvios) e a propriedade privada
  `tomcrmReservationId`. Falhas usam espera crescente; após 8 tentativas ficam
  como erro e “Sincronizar agora” tenta de novo. Eventos criados no Google só têm
  o horário alterado pelo CRM; título e descrição continuam os do Google.
- **Google → CRM:** leitura incremental (`syncToken`) a cada minuto. Eventos novos
  aparecem como agendamentos de origem Google; dia inteiro vira bloqueio do dia;
  “Disponível”, recusados e excluídos liberam o horário. Mudanças do CRM ainda não
  enviadas prevalecem. Evento marcado no Google por cima de outro agendamento é
  mantido e sinalizado como conflito (não some, não bloqueia a gravação).
- **Desconectar:** revoga o acesso no Google, remove do CRM o que veio só do Google
  e mantém os agendamentos do CRM (e os eventos já criados no Google).
- **Configuração do servidor:** `GOOGLE_CALENDAR_CLIENT_ID`,
  `GOOGLE_CALENDAR_CLIENT_SECRET`, `NEXT_PUBLIC_SITE_URL` (callback
  `/api/aglabs/agenda/google/callback` cadastrado no cliente OAuth) e o cron
  `GET /api/aglabs/agenda/google/cron` com `x-cron-secret` a cada minuto.
  Enquanto o app OAuth estiver em modo Teste no Google, só contas cadastradas como
  testadoras conectam e o acesso expira a cada 7 dias (o painel pede reconexão).
- **Revogação e reconexão:** a sincronização também exige a concessão de Agenda
  da empresa. Uma renovação atrasada não pode substituir nem desconectar uma
  conta Google conectada depois; falha ao guardar o acesso interrompe aquele
  ciclo. A antecedência filtra a grade original do expediente, sem deslocá-la.
  A migração `9037` confere a conexão e a concessão na mesma transação de cada
  gravação da sincronização. Respostas da agenda substituída não importam eventos,
  confirmam envios nem limpam o espelho da conexão nova. A RPC é só do servidor.

### Teste de integração da sincronização

```bash
AGENDA_IT_SUPABASE_URL=... AGENDA_IT_SERVICE_KEY=... \
AGENDA_IT_ACCOUNT_ID=... AGENDA_IT_PROFESSIONAL_ID=... \
npx vitest run src/aglabs/agenda/google/sync.integration.test.ts
```

Usa um banco local descartável com uma profissional ativa e sem reservas, e um
Google Agenda simulado em memória.

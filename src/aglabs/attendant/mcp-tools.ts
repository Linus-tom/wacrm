// Tool definitions the managed agent sees (MCP tools/list).

/** API key scope for AG LABS agents; not grantable from the settings screen. */
export const ATTENDANT_SCOPE = 'aglabs:attendant';

const conversa = {
  type: 'string',
  description: 'Referência da conversa enviada no contexto do Tom CRM (começa com "c.").',
};
const profissional = {
  type: 'string',
  description: 'Id do profissional. Só é necessário quando a empresa tem mais de um.',
};
const data = { type: 'string', description: 'Data no formato AAAA-MM-DD (fuso da empresa).' };
const hora = { type: 'string', description: 'Hora de início no formato HH:MM (fuso da empresa).' };
const agendamento = { type: 'string', description: 'Código do agendamento.' };

export const AGENDA_TOOLS = [
  {
    name: 'agenda_horarios_livres',
    description:
      'Lista os horários livres para agendar, dentro do expediente e respeitando a antecedência mínima. Use antes de oferecer horários.',
    inputSchema: {
      type: 'object',
      properties: {
        conversa,
        data: { ...data, description: 'Primeiro dia da busca (AAAA-MM-DD). Padrão: hoje.' },
        dias: { type: 'integer', minimum: 1, maximum: 7, description: 'Quantos dias consultar (1 a 7). Padrão: 3.' },
        profissional,
      },
      required: ['conversa'],
      additionalProperties: false,
    },
  },
  {
    name: 'agenda_marcar',
    description:
      'Marca um horário livre para o cliente desta conversa. Só chame depois que o cliente escolher o horário.',
    inputSchema: {
      type: 'object',
      properties: {
        conversa,
        data,
        hora,
        nome: {
          type: 'string',
          maxLength: 120,
          description: 'Nome completo do cliente, como ele informou na conversa.',
        },
        observacao: {
          type: 'string',
          maxLength: 500,
          description: 'Resumo para a equipe: modalidade (presencial ou online), objetivo e outros dados combinados.',
        },
        profissional,
      },
      required: ['conversa', 'data', 'hora'],
      additionalProperties: false,
    },
  },
  {
    name: 'agenda_meus_agendamentos',
    description: 'Lista os agendamentos futuros do cliente desta conversa, com os códigos.',
    inputSchema: {
      type: 'object',
      properties: { conversa },
      required: ['conversa'],
      additionalProperties: false,
    },
  },
  {
    name: 'agenda_remarcar',
    description: 'Muda um agendamento do cliente desta conversa para outro horário livre.',
    inputSchema: {
      type: 'object',
      properties: { conversa, agendamento, data, hora },
      required: ['conversa', 'agendamento', 'data', 'hora'],
      additionalProperties: false,
    },
  },
  {
    name: 'agenda_desmarcar',
    description: 'Desmarca um agendamento do cliente desta conversa.',
    inputSchema: {
      type: 'object',
      properties: { conversa, agendamento },
      required: ['conversa', 'agendamento'],
      additionalProperties: false,
    },
  },
] as const;

export const ORDER_TOOLS = [
  {
    name: 'pedidos_registrar',
    description:
      'Registra o pedido que o cliente desta conversa confirmou. Só chame depois de repetir o pedido ao cliente e ele confirmar. O pedido entra como Novo e a equipe é avisada.',
    inputSchema: {
      type: 'object',
      properties: {
        conversa,
        itens: {
          type: 'string',
          maxLength: 500,
          description: 'Itens, quantidades e observações combinados (ex.: "2 buquês de rosas vermelhas, cartão: Feliz aniversário").',
        },
        entrega_ou_retirada: { type: 'string', enum: ['entrega', 'retirada'], description: 'Como o cliente vai receber.' },
        valor: { type: 'number', minimum: 0, description: 'Valor total em reais, se já foi informado ao cliente.' },
        nome: { type: 'string', maxLength: 120, description: 'Nome do cliente, como ele informou na conversa.' },
      },
      required: ['conversa', 'itens'],
      additionalProperties: false,
    },
  },
  {
    name: 'pedidos_do_cliente',
    description: 'Lista os pedidos mais recentes do cliente desta conversa, com a etapa de cada um. Use quando o cliente perguntar pelo pedido.',
    inputSchema: {
      type: 'object',
      properties: { conversa },
      required: ['conversa'],
      additionalProperties: false,
    },
  },
] as const;

/** Tools of each module, in the order the agent sees them. */
export const MODULE_TOOLS = { agenda: AGENDA_TOOLS, orders: ORDER_TOOLS } as const;

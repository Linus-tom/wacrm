// AG LABS: what the assistant knows about the CRM (#38). Kept short and
// in Portuguese: it goes into every request. Update it when screens or
// features change.
export const CRM_GUIDE = `
## Como o CRM funciona
- Modo Assistente (padrão, telas enxutas) e Modo Avançado (todas as ferramentas). Troca no menu do perfil (avatar), no rodapé da barra lateral ou no canto superior direito.
- Início (/inicio): pedidos ao assistente, tarefas sugeridas e números da semana. Visão geral completa em /dashboard?visao=geral.
- Conversas (/inbox): caixa de entrada do WhatsApp. Atribuir a um atendente, marcar etiquetas, fechar conversa, usar respostas rápidas (digite / no campo de mensagem).
- Contatos (/contacts): cadastro, importação por CSV, etiquetas e campos personalizados.
- Funil (/pipelines): negócios em etapas (arrastar entre colunas).
- Automações (/automacoes): três tipos.
  - Automações (/automations): "quando X acontecer, faça Y". Gatilhos: mensagem recebida, primeira mensagem do contato, palavra-chave, contato novo, conversa atribuída, etiqueta adicionada, horário. Passos: enviar mensagem, botões, lista, modelo, etiqueta, atribuir, atualizar campo, criar negócio, esperar, condição, webhook, fechar conversa.
  - Fluxos (/flows): conversas guiadas em blocos visuais, com menus de opções. No WhatsApp por QR Code, botões e listas viram um menu numerado e o cliente responde com o número.
  - Agentes de IA (/agents): a IA que responde os clientes no WhatsApp. Tem instruções, base de conhecimento e passa para um humano quando precisa. É diferente de você: você ajuda a equipe por dentro do CRM.
- Campanhas (/broadcasts): disparo de um modelo para uma lista. No WhatsApp por QR Code as mensagens saem uma por vez, com pausa aleatória e limite diário, para evitar bloqueio do número.
- Configurações (/settings): WhatsApp (conexão por QR Code ou API oficial da Meta), modelos de mensagem (/settings?tab=templates), respostas rápidas (/settings?tab=quick-replies), equipe (/settings?tab=members), etiquetas, campos.
- Modelos de mensagem: com a API oficial passam por aprovação da Meta e são obrigatórios fora da janela de 24h. Com QR Code ficam prontos ao salvar e não há janela de 24h.
- Variáveis: nos modelos use {{1}}, {{2}} (preenchidos no envio, por exemplo com o nome do contato). Nas automações só existe {{message.text}} (a mensagem que o cliente mandou); não há variável de nome. Respostas rápidas não têm variáveis.
- Etiquetas e campos: em Configurações → Campos e etiquetas (/settings?tab=fields).
`.trim();

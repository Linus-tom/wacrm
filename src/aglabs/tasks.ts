// AG LABS: common tasks offered on Início and in the assistant panel.
// Each links to the screen that does it today; #38 turns them into
// assistant requests.
import {
  MessageSquareText,
  Radio,
  Workflow,
  Bot,
  type LucideIcon,
} from 'lucide-react';

export interface Task {
  title: string;
  description: string;
  href: string;
  icon: LucideIcon;
  permission?: 'send-messages' | 'edit-settings';
}

export const TASKS: Task[] = [
  {
    title: 'Ver conversas',
    description: 'Abra a caixa de entrada da equipe',
    href: '/inbox',
    icon: MessageSquareText,
  },
  {
    title: 'Criar um fluxo',
    description: 'Monte um roteiro para o atendimento',
    href: '/flows',
    icon: Workflow,
    permission: 'send-messages',
  },
  {
    title: 'Criar campanha',
    description: 'Prepare uma mensagem para vários contatos',
    href: '/broadcasts/new',
    icon: Radio,
    permission: 'send-messages',
  },
  {
    title: 'Configurar agente de atendimento',
    description: 'Escolha como a IA responde no WhatsApp',
    href: '/agents',
    icon: Bot,
    permission: 'edit-settings',
  },
];

import { describe, it, expect } from 'vitest';
import { createTranslator } from 'next-intl';
import type { Translate } from '@/lib/i18n/translate';
import { notificationText } from './notification-text';
import pt from '../../../messages/pt.json';
import en from '../../../messages/en.json';
import es from '../../../messages/es.json';
import ko from '../../../messages/ko.json';

const notice = { type: 'agent_handoff_requested', title: 'Stored title' } as const;
const locales = { pt, en, es, ko } as const;

describe('notificação de atendimento humano', () => {
  it.each(Object.entries(locales))('localiza a notificação e preserva o nome em %s', (locale, messages) => {
    const t = createTranslator({ locale, messages, namespace: 'Notifications' }) as Translate;
    expect(notificationText(notice, { contact: 'Cliente de teste' }, t)).toEqual({
      title: messages.Notifications.handoffTitle,
      body: messages.Notifications.handoffBody.replace('{contact}', 'Cliente de teste'),
    });
    expect(notificationText(notice, {}, t).body).toBe(
      messages.Notifications.handoffBody.replace('{contact}', messages.Notifications.unknownContact),
    );
  });
});

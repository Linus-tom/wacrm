import { beforeAll, describe, expect, it } from 'vitest';
import { contactRef, conversationRef, verifyConversationRef, verifyRef } from './ref';

const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';
const C = '33333333-3333-4333-8333-333333333333';

beforeAll(() => {
  process.env.ENCRYPTION_KEY = 'ab'.repeat(32);
});

describe('conversation reference', () => {
  it('round-trips for the company that issued it', () => {
    expect(verifyConversationRef(A, conversationRef(A, C))).toBe(C);
  });
  it('is rejected for another company', () => {
    expect(verifyConversationRef(B, conversationRef(A, C))).toBeNull();
  });
  it('rejects a tampered conversation id or signature', () => {
    const ref = conversationRef(A, C);
    expect(verifyConversationRef(A, ref.replace(C, B))).toBeNull();
    expect(verifyConversationRef(A, `${ref.slice(0, -1)}${ref.endsWith('A') ? 'B' : 'A'}`)).toBeNull();
    expect(verifyConversationRef(A, 'c.not-a-uuid.xxxxxxxxxxxxxxxxxxxxxx')).toBeNull();
    expect(verifyConversationRef(A, 42)).toBeNull();
  });
  it('tells a test-contact reference apart from a conversation one', () => {
    expect(verifyRef(A, contactRef(A, C))).toEqual({ contactId: C });
    expect(verifyConversationRef(A, contactRef(A, C))).toBeNull();
    expect(verifyRef(A, contactRef(A, C).replace(/^k\./, 'c.'))).toBeNull();
    expect(verifyRef(B, contactRef(A, C))).toBeNull();
  });
});

import { toEventMessage } from './event-message.js';
import { AccountOpened } from '@domain/accounts/account/account-events.js';

describe('toEventMessage', () => {
  it('conserva los campos del contrato de mensajes (aggregateId -> accountId)', () => {
    const event = new AccountOpened('acc-1', new Date('2026-01-01T00:00:00.000Z'));
    expect(toEventMessage(event)).toEqual({
      schemaVersion: '1',
      accountId: 'acc-1',
      eventId: event.eventId,
      type: 'ACCOUNT_CREATED',
      occurredAt: '2026-01-01T00:00:00.000Z',
    });
  });
});

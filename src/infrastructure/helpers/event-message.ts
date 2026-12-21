import type { DomainEvent } from '@domain/shared/domain-event.js';

/**
 * Mapeo evento de dominio -> cuerpo del mensaje. Conserva EXACTAMENTE los campos
 * del contrato de mensajes existente (schemaVersion, accountId, eventId, type,
 * occurredAt); `aggregateId` del dominio se publica como `accountId`.
 */
export interface AccountEventMessage {
  schemaVersion: string;
  accountId: string;
  eventId: string;
  type: string;
  occurredAt: string;
}

export function toEventMessage(event: DomainEvent): AccountEventMessage {
  return {
    schemaVersion: event.schemaVersion,
    accountId: event.aggregateId,
    eventId: event.eventId,
    type: event.type,
    occurredAt: event.occurredAt,
  };
}

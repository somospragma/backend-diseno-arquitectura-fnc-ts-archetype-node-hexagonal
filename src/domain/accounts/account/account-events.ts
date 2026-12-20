import { BaseDomainEvent } from '../../shared/domain-event.js';

/**
 * Eventos del agregado Account. El `type` es el codigo estable que ya consume el
 * contrato de mensajes (no renombrar: rompe a los suscriptores).
 */
export class AccountOpened extends BaseDomainEvent {
  readonly type = 'ACCOUNT_CREATED';
  constructor(accountId: string, occurredAt: Date) {
    super(accountId, occurredAt);
  }
}

export class AccountUpdated extends BaseDomainEvent {
  readonly type = 'ACCOUNT_UPDATED';
  constructor(accountId: string, occurredAt: Date) {
    super(accountId, occurredAt);
  }
}

export class AccountDeleted extends BaseDomainEvent {
  readonly type = 'ACCOUNT_DELETED';
  constructor(accountId: string, occurredAt: Date) {
    super(accountId, occurredAt);
  }
}

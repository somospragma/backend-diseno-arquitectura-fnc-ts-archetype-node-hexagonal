import type { DomainEvent } from '@domain/shared/domain-event.js';

/**
 * [Perfil BIAN v14] Mapeo evento de dominio -> canal AsyncAPI del CR
 * (contracts/bian/asyncapi/CurrentAccount.yaml). AccountOpened (ACCOUNT_CREATED)
 * -> CurrentAccountFacility/Created; AccountUpdated -> .../Updated. El borrado no
 * tiene canal BIAN.
 */
export const BIAN_EVENT_CHANNELS: Readonly<Record<string, string>> = {
  ACCOUNT_CREATED: 'CurrentAccountFacility/Created',
  ACCOUNT_UPDATED: 'CurrentAccountFacility/Updated',
};

export function toBianChannel(event: DomainEvent): string | undefined {
  return BIAN_EVENT_CHANNELS[event.type];
}

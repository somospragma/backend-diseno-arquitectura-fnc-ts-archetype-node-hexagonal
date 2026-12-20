import type { AccountStatus } from './account/account-status.js';

/** Criterios de busqueda (campos nulos no filtran). Pertenece al contexto Accounts. */
export interface AccountSearchCriteria {
  status?: AccountStatus;
  accountType?: string;
  holderName?: string;
}

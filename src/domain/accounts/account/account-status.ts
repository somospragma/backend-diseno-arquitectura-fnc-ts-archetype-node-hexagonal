import { ValidationException } from '../../shared/errors.js';

export const ACCOUNT_STATUSES = ['ACTIVE', 'FROZEN', 'CLOSED'] as const;

/** Estado de la cuenta (enum cerrado). */
export type AccountStatus = (typeof ACCOUNT_STATUSES)[number];

export function parseAccountStatus(raw: string): AccountStatus {
  const found = ACCOUNT_STATUSES.find((s) => s === raw);
  if (!found) {
    throw new ValidationException('Invalid account status');
  }
  return found;
}

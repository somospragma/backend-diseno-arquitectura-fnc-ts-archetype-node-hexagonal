import { BusinessException } from '../shared/errors.js';

export class AccountNotFoundException extends BusinessException {
  constructor(id: string) {
    super('ACC-404-001', `Account not found: ${id}`);
  }
}

import { ValidationException } from '../shared/errors.js';
import type { Iban } from '../shared/iban.js';
import type { MonetaryAmount } from '../shared/monetary-amount.js';
import type { ValueObject } from '../shared/value-object.js';

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

/**
 * [Perfil ISO 20022] Estado de saldo de una cuenta (origen del camt.053): IBAN,
 * saldo (importe + moneda; negativo = debito) y fecha de valor (YYYY-MM-DD).
 */
export class BalanceStatement implements ValueObject {
  private constructor(
    readonly account: Iban,
    readonly balance: MonetaryAmount,
    readonly date: string,
  ) {
    Object.freeze(this);
  }

  static of(account: Iban, balance: MonetaryAmount, date: string): BalanceStatement {
    const match = ISO_DATE.exec(date);
    if (!match) {
      throw new ValidationException('Invalid statement date');
    }
    const [, y, m, d] = match;
    const parsed = new Date(Date.UTC(Number(y), Number(m) - 1, Number(d)));
    if (parsed.toISOString().slice(0, 10) !== date) {
      throw new ValidationException('Invalid statement date');
    }
    return new BalanceStatement(account, balance, date);
  }

  equals(other: unknown): boolean {
    return (
      other instanceof BalanceStatement &&
      other.account.equals(this.account) &&
      other.balance.equals(this.balance) &&
      other.date === this.date
    );
  }
}

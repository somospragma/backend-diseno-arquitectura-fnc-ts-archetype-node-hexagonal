import { ValidationException } from '../../shared/errors.js';
import type { ValueObject } from '../../shared/value-object.js';

/**
 * Saldo de la cuenta: numero finito no negativo (semantica actual del arquetipo,
 * que no fija escala ni moneda). Para importes con moneda y escala ISO 4217 usar
 * `MonetaryAmount` del shared kernel.
 */
export class Money implements ValueObject {
  private constructor(readonly amount: number) {
    Object.freeze(this);
  }

  static of(amount: number): Money {
    if (!Number.isFinite(amount) || amount < 0) {
      throw new ValidationException('Balance must be a non-negative finite number');
    }
    return new Money(amount);
  }

  equals(other: unknown): boolean {
    return other instanceof Money && other.amount === this.amount;
  }
}

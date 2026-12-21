import { ValidationException } from '../../shared/errors.js';
import type { ValueObject } from '../../shared/value-object.js';

const MAX_LENGTH = 128;

/** Identidad de la cuenta (value object). Los ids generados son UUID. */
export class AccountId implements ValueObject {
  private constructor(readonly value: string) {
    Object.freeze(this);
  }

  static of(raw: string): AccountId {
    if (raw.trim().length === 0 || raw.length > MAX_LENGTH) {
      throw new ValidationException('Invalid account id');
    }
    return new AccountId(raw);
  }

  static generate(): AccountId {
    return new AccountId(crypto.randomUUID());
  }

  equals(other: unknown): boolean {
    return other instanceof AccountId && other.value === this.value;
  }

  toString(): string {
    return this.value;
  }
}

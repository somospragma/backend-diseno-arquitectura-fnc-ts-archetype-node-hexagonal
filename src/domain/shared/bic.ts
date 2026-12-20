import { ValidationException } from './errors.js';
import type { ValueObject } from './value-object.js';

const BIC = /^[A-Z]{4}[A-Z]{2}[A-Z0-9]{2}([A-Z0-9]{3})?$/;

/** BIC / SWIFT (ISO 9362): 8 u 11 caracteres. */
export class Bic implements ValueObject {
  private constructor(readonly value: string) {
    Object.freeze(this);
  }

  static of(raw: string): Bic {
    const normalized = raw.trim().toUpperCase();
    if (!BIC.test(normalized)) {
      throw new ValidationException('Invalid BIC');
    }
    return new Bic(normalized);
  }

  equals(other: unknown): boolean {
    return other instanceof Bic && other.value === this.value;
  }

  toString(): string {
    return this.value;
  }
}

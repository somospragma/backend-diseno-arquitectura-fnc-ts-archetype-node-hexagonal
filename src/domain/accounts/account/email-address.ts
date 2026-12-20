import { ValidationException } from '../../shared/errors.js';
import type { ValueObject } from '../../shared/value-object.js';

const MAX_LENGTH = 254;
const SHAPE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Correo electronico (PII). El mensaje de error nunca incluye el valor. */
export class EmailAddress implements ValueObject {
  private constructor(readonly value: string) {
    Object.freeze(this);
  }

  static of(raw: string): EmailAddress {
    if (raw.length > MAX_LENGTH || !SHAPE.test(raw)) {
      throw new ValidationException('Invalid email address');
    }
    return new EmailAddress(raw);
  }

  equals(other: unknown): boolean {
    return other instanceof EmailAddress && other.value === this.value;
  }
}

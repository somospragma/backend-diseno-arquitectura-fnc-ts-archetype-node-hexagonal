import { ValidationException } from './errors.js';
import type { ValueObject } from './value-object.js';

const SHAPE = /^[A-Z]{2}[0-9]{2}[A-Z0-9]{11,30}$/;

/** Mod 97 de la cadena numerica obtenida al convertir letras (A=10..Z=35). */
function mod97(text: string): number {
  let remainder = 0;
  for (const ch of text) {
    const code = ch.charCodeAt(0);
    const chunk = code >= 65 ? String(code - 55) : ch;
    remainder = Number(String(remainder) + chunk) % 97;
  }
  return remainder;
}

/** IBAN (ISO 13616): normalizado, 15-34 caracteres, mod 97 == 1. */
export class Iban implements ValueObject {
  private constructor(readonly value: string) {
    Object.freeze(this);
  }

  static of(raw: string): Iban {
    const normalized = raw.replace(/\s+/g, '').toUpperCase();
    if (!SHAPE.test(normalized)) {
      throw new ValidationException('Invalid IBAN format');
    }
    if (mod97(normalized.slice(4) + normalized.slice(0, 4)) !== 1) {
      throw new ValidationException('Invalid IBAN check digits');
    }
    return new Iban(normalized);
  }

  /** Construye un IBAN valido calculando los digitos de control (pais + BBAN). */
  static fromBban(countryCode: string, bban: string): Iban {
    const country = countryCode.toUpperCase();
    const body = bban.replace(/\s+/g, '').toUpperCase();
    if (!/^[A-Z]{2}$/.test(country) || !/^[A-Z0-9]{11,30}$/.test(body)) {
      throw new ValidationException('Invalid IBAN parts');
    }
    const check = 98 - mod97(body + country + '00');
    return Iban.of(`${country}${String(check).padStart(2, '0')}${body}`);
  }

  get countryCode(): string {
    return this.value.slice(0, 2);
  }

  /** Representacion en grupos de 4 para impresion. */
  toFormatted(): string {
    return this.value.replace(/(.{4})/g, '$1 ').trim();
  }

  equals(other: unknown): boolean {
    return other instanceof Iban && other.value === this.value;
  }

  toString(): string {
    return this.value;
  }
}

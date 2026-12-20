import { CurrencyCode } from './currency-code.js';
import { ValidationException } from './errors.js';
import type { ValueObject } from './value-object.js';

const DECIMAL = /^(-)?(\d+)(?:\.(\d+))?$/;

/**
 * Importe monetario: decimal exacto (unidades menores como bigint, sin floats) +
 * moneda ISO 4217. La escala maxima la fija la moneda (JPY 0, USD 2, KWD 3...).
 * Admite negativos (debito); la regla de no-negatividad del saldo vive en `Money`.
 */
export class MonetaryAmount implements ValueObject {
  private constructor(
    private readonly minor: bigint,
    readonly currency: CurrencyCode,
  ) {
    Object.freeze(this);
  }

  /** `amount` decimal en string o number finito (sin notacion exponencial). */
  static of(amount: string | number, currency: CurrencyCode): MonetaryAmount {
    const text = typeof amount === 'number' ? String(amount) : amount;
    const match = DECIMAL.exec(text);
    if (!match) {
      throw new ValidationException('Invalid monetary amount');
    }
    const [, sign, integer, fraction = ''] = match;
    if (fraction.length > currency.minorUnits) {
      throw new ValidationException('Monetary amount exceeds currency scale');
    }
    const digits = integer + fraction.padEnd(currency.minorUnits, '0');
    const abs = BigInt(digits);
    return new MonetaryAmount(sign ? -abs : abs, currency);
  }

  static ofMinorUnits(minor: bigint, currency: CurrencyCode): MonetaryAmount {
    return new MonetaryAmount(minor, currency);
  }

  get minorUnits(): bigint {
    return this.minor;
  }

  isNegative(): boolean {
    return this.minor < 0n;
  }

  /** Valor absoluto (misma moneda). */
  abs(): MonetaryAmount {
    return new MonetaryAmount(this.minor < 0n ? -this.minor : this.minor, this.currency);
  }

  /** Decimal exacto con la escala de la moneda, p. ej. "10.50", "1000" (JPY). */
  toDecimalString(): string {
    const scale = this.currency.minorUnits;
    const negative = this.minor < 0n;
    const digits = (negative ? -this.minor : this.minor).toString().padStart(scale + 1, '0');
    const integer = digits.slice(0, digits.length - scale);
    const fraction = digits.slice(digits.length - scale);
    return `${negative ? '-' : ''}${integer}${scale > 0 ? `.${fraction}` : ''}`;
  }

  equals(other: unknown): boolean {
    return (
      other instanceof MonetaryAmount &&
      other.minor === this.minor &&
      other.currency.equals(this.currency)
    );
  }
}

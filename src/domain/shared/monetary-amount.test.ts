import * as fc from 'fast-check';
import { CurrencyCode } from './currency-code.js';
import { ValidationException } from './errors.js';
import { MonetaryAmount } from './monetary-amount.js';
import { monetaryAmountArb } from '../../test-support/arbitraries.js';

const usd = CurrencyCode.of('USD');
const jpy = CurrencyCode.of('JPY');
const kwd = CurrencyCode.of('KWD');

describe('MonetaryAmount', () => {
  it('normaliza a la escala de la moneda', () => {
    expect(MonetaryAmount.of('10', usd).toDecimalString()).toBe('10.00');
    expect(MonetaryAmount.of('10.5', usd).toDecimalString()).toBe('10.50');
    expect(MonetaryAmount.of(10.5, usd).toDecimalString()).toBe('10.50');
    expect(MonetaryAmount.of('1000', jpy).toDecimalString()).toBe('1000');
    expect(MonetaryAmount.of('1.234', kwd).toDecimalString()).toBe('1.234');
    expect(MonetaryAmount.of('0.05', usd).toDecimalString()).toBe('0.05');
  });

  it('soporta negativos (debito), cero y valor absoluto', () => {
    const neg = MonetaryAmount.of('-3.20', usd);
    expect(neg.isNegative()).toBe(true);
    expect(neg.toDecimalString()).toBe('-3.20');
    expect(neg.abs().toDecimalString()).toBe('3.20');
    expect(MonetaryAmount.of('-0', usd).isNegative()).toBe(false);
    expect(MonetaryAmount.of('5', usd).abs().toDecimalString()).toBe('5.00');
  });

  it('rechaza mas decimales que la escala de la moneda', () => {
    expect(() => MonetaryAmount.of('1.5', jpy)).toThrow(ValidationException);
    expect(() => MonetaryAmount.of('1.001', usd)).toThrow(ValidationException);
  });

  it.each(['', 'abc', '1e5', '1,5', '--1', '.5', '5.'])('rechaza formato %p', (raw) => {
    expect(() => MonetaryAmount.of(raw, usd)).toThrow(ValidationException);
  });

  it('rechaza numeros no decimales (NaN, Infinity, notacion exponencial)', () => {
    expect(() => MonetaryAmount.of(Number.NaN, usd)).toThrow(ValidationException);
    expect(() => MonetaryAmount.of(Number.POSITIVE_INFINITY, usd)).toThrow(ValidationException);
    expect(() => MonetaryAmount.of(1e21, usd)).toThrow(ValidationException);
  });

  it('igualdad por importe y moneda, e inmutabilidad', () => {
    const a = MonetaryAmount.of('1.00', usd);
    expect(a.equals(MonetaryAmount.of('1', usd))).toBe(true);
    expect(a.equals(MonetaryAmount.of('1', jpy))).toBe(false);
    expect(a.equals(MonetaryAmount.of('2', usd))).toBe(false);
    expect(a.equals('1.00')).toBe(false);
    expect(Object.isFrozen(a)).toBe(true);
    expect(a.minorUnits).toBe(100n);
  });

  it('PBT round-trip: ofMinorUnits -> toDecimalString -> of conserva el importe', () => {
    fc.assert(
      fc.property(monetaryAmountArb, (amount) => {
        const again = MonetaryAmount.of(amount.toDecimalString(), amount.currency);
        expect(again.equals(amount)).toBe(true);
      }),
    );
  });

  it('PBT invariante: la escala del texto nunca excede el exponente de la moneda', () => {
    fc.assert(
      fc.property(monetaryAmountArb, (amount) => {
        const [, fraction = ''] = amount.toDecimalString().split('.');
        expect(fraction.length).toBe(amount.currency.minorUnits);
      }),
    );
  });
});

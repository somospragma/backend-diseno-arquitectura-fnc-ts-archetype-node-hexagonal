import * as fc from 'fast-check';
import { CurrencyCode } from './currency-code.js';
import { ValidationException } from './errors.js';
import { currencyCodeArb } from '../../test-support/arbitraries.js';

describe('CurrencyCode', () => {
  it('acepta codigos ISO 4217 y expone el exponente', () => {
    expect(CurrencyCode.of('USD').minorUnits).toBe(2);
    expect(CurrencyCode.of('JPY').minorUnits).toBe(0);
    expect(CurrencyCode.of('CLP').minorUnits).toBe(0);
    expect(CurrencyCode.of('KWD').minorUnits).toBe(3);
    expect(CurrencyCode.of('BHD').minorUnits).toBe(3);
    expect(CurrencyCode.of('CLF').minorUnits).toBe(4);
  });

  it.each(['usd', 'US', 'USDX', 'ZZZ', '', 'U5D'])('rechaza %p', (raw) => {
    expect(() => CurrencyCode.of(raw)).toThrow(ValidationException);
  });

  it('es igual por valor, inmutable y se imprime como su codigo', () => {
    const a = CurrencyCode.of('EUR');
    expect(a.equals(CurrencyCode.of('EUR'))).toBe(true);
    expect(a.equals(CurrencyCode.of('USD'))).toBe(false);
    expect(a.equals('EUR')).toBe(false);
    expect(Object.isFrozen(a)).toBe(true);
    expect(`${a}`).toBe('EUR');
  });

  it('all() lista los codigos soportados ordenados y sin duplicados', () => {
    const all = CurrencyCode.all();
    expect(all).toContain('USD');
    expect([...all].sort()).toEqual([...all]);
    expect(new Set(all).size).toBe(all.length);
  });

  it('PBT: todo codigo de la lista se construye y conserva su valor', () => {
    fc.assert(
      fc.property(currencyCodeArb, (code) => {
        expect(CurrencyCode.of(code.value).equals(code)).toBe(true);
        expect([0, 2, 3, 4]).toContain(code.minorUnits);
      }),
    );
  });
});

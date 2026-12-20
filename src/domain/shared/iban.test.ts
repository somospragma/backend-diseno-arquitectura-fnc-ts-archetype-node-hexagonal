import * as fc from 'fast-check';
import { ValidationException } from './errors.js';
import { Iban } from './iban.js';
import { ibanArb } from '../../test-support/arbitraries.js';

describe('Iban', () => {
  it('acepta IBAN reales (normaliza espacios y mayusculas)', () => {
    expect(Iban.of('GB82 WEST 1234 5698 7654 32').value).toBe('GB82WEST12345698765432');
    expect(Iban.of('de89370400440532013000').countryCode).toBe('DE');
    expect(Iban.of('ES9121000418450200051332').toFormatted()).toBe('ES91 2100 0418 4502 0005 1332');
  });

  it('rechaza formato invalido, digitos de control incorrectos y longitudes fuera de rango', () => {
    expect(() => Iban.of('')).toThrow(ValidationException);
    expect(() => Iban.of('1234')).toThrow(ValidationException);
    expect(() => Iban.of('GB82WEST12345698765433')).toThrow(ValidationException); // mod97 != 1
    expect(() => Iban.of('GB82WEST1234')).toThrow(ValidationException); // < 15
    expect(() => Iban.of('GB82' + 'A'.repeat(31))).toThrow(ValidationException); // > 34
  });

  it('fromBban calcula los digitos de control y valida las partes', () => {
    expect(Iban.fromBban('GB', 'WEST12345698765432').value).toBe('GB82WEST12345698765432');
    expect(() => Iban.fromBban('G', 'WEST12345698765432')).toThrow(ValidationException);
    expect(() => Iban.fromBban('GB', 'short')).toThrow(ValidationException);
  });

  it('igualdad por valor e inmutabilidad', () => {
    const a = Iban.of('GB82WEST12345698765432');
    expect(a.equals(Iban.of('GB82 WEST 1234 5698 7654 32'))).toBe(true);
    expect(a.equals(Iban.of('DE89370400440532013000'))).toBe(false);
    expect(a.equals('GB82WEST12345698765432')).toBe(false);
    expect(Object.isFrozen(a)).toBe(true);
    expect(`${a}`).toBe('GB82WEST12345698765432');
  });

  it('PBT: todo IBAN generado es valido y su forma impresa se re-parsea igual', () => {
    fc.assert(
      fc.property(ibanArb, (iban) => {
        expect(Iban.of(iban.toFormatted()).equals(iban)).toBe(true);
        expect(iban.value.length).toBeGreaterThanOrEqual(15);
        expect(iban.value.length).toBeLessThanOrEqual(34);
      }),
    );
  });

  it('PBT: alterar un digito de control de un IBAN valido lo invalida', () => {
    fc.assert(
      fc.property(ibanArb, fc.integer({ min: 1, max: 9 }), (iban, delta) => {
        const digit = Number(iban.value[2]);
        const altered = `${iban.value.slice(0, 2)}${(digit + delta) % 10}${iban.value.slice(3)}`;
        expect(() => Iban.of(altered)).toThrow(ValidationException);
      }),
    );
  });
});

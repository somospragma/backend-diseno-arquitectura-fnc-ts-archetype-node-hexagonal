import * as fc from 'fast-check';
import { Bic } from './bic.js';
import { ValidationException } from './errors.js';
import { bicArb } from '../../test-support/arbitraries.js';

describe('Bic', () => {
  it('acepta 8 y 11 caracteres y normaliza', () => {
    expect(Bic.of('deutdeff').value).toBe('DEUTDEFF');
    expect(Bic.of(' DEUTDEFF500 ').value).toBe('DEUTDEFF500');
  });

  it.each(['', 'DEUTDEF', 'DEUTDEFF5', 'DEUTDEFF5000', '1EUTDEFF', 'DEUT1EFF', 'DEUT-EFF'])(
    'rechaza %p',
    (raw) => {
      expect(() => Bic.of(raw)).toThrow(ValidationException);
    },
  );

  it('igualdad por valor e inmutabilidad', () => {
    const a = Bic.of('DEUTDEFF');
    expect(a.equals(Bic.of('deutdeff'))).toBe(true);
    expect(a.equals(Bic.of('DEUTDEFF500'))).toBe(false);
    expect(a.equals('DEUTDEFF')).toBe(false);
    expect(Object.isFrozen(a)).toBe(true);
    expect(`${a}`).toBe('DEUTDEFF');
  });

  it('PBT: todo BIC generado con el formato ISO 9362 es aceptado', () => {
    fc.assert(
      fc.property(bicArb, (raw) => {
        expect(Bic.of(raw).value).toBe(raw);
      }),
    );
  });
});

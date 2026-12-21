import { BalanceStatement } from './balance-statement.js';
import { ValidationException } from '../shared/errors.js';
import { CurrencyCode } from '../shared/currency-code.js';
import { Iban } from '../shared/iban.js';
import { MonetaryAmount } from '../shared/monetary-amount.js';

const iban = Iban.of('GB82WEST12345698765432');
const amount = MonetaryAmount.of('10.00', CurrencyCode.of('USD'));

describe('BalanceStatement', () => {
  it('se construye con IBAN, saldo y fecha validos', () => {
    const s = BalanceStatement.of(iban, amount, '2026-02-28');
    expect(s.date).toBe('2026-02-28');
    expect(s.equals(BalanceStatement.of(iban, amount, '2026-02-28'))).toBe(true);
    expect(Object.isFrozen(s)).toBe(true);
  });

  it('distingue por fecha, saldo y cuenta', () => {
    const s = BalanceStatement.of(iban, amount, '2026-02-28');
    const otherDate = BalanceStatement.of(iban, amount, '2026-03-01');
    const eleven = MonetaryAmount.of('11', amount.currency);
    const otherAmount = BalanceStatement.of(iban, eleven, '2026-02-28');
    const otherIban = BalanceStatement.of(Iban.of('DE89370400440532013000'), amount, '2026-02-28');
    expect(s.equals(otherDate)).toBe(false);
    expect(s.equals(otherAmount)).toBe(false);
    expect(s.equals(otherIban)).toBe(false);
    expect(s.equals('x')).toBe(false);
  });

  it.each(['2026-02-30', '2026-13-01', '26-01-01', '2026/01/01', ''])('rechaza fecha %p', (d) => {
    expect(() => BalanceStatement.of(iban, amount, d)).toThrow(ValidationException);
  });

  it('acepta 29 de febrero de un anio bisiesto', () => {
    expect(BalanceStatement.of(iban, amount, '2024-02-29').date).toBe('2024-02-29');
  });
});

/**
 * Generadores (fast-check) de dominio reutilizables: IBAN validos (mod 97),
 * monedas de la lista ISO 4217 embebida, importes con la escala de la moneda, BIC
 * y fechas. No usar primitivos crudos para tipos de dominio (PBT-07).
 */
import * as fc from 'fast-check';
import { CurrencyCode } from '@domain/shared/currency-code.js';
import { MonetaryAmount } from '@domain/shared/monetary-amount.js';
import { Iban } from '@domain/shared/iban.js';
import { BalanceStatement } from '@domain/accounts/balance-statement.js';

const UPPER = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');
const ALNUM = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'.split('');

const chars = (alphabet: string[], min: number, max: number): fc.Arbitrary<string> =>
  fc.array(fc.constantFrom(...alphabet), { minLength: min, maxLength: max }).map((a) => a.join(''));

export const currencyCodeArb: fc.Arbitrary<CurrencyCode> = fc
  .constantFrom(...CurrencyCode.all())
  .map((code) => CurrencyCode.of(code));

export const ibanArb: fc.Arbitrary<Iban> = fc
  .tuple(chars(UPPER, 2, 2), chars(ALNUM, 11, 30))
  .map(([country, bban]) => Iban.fromBban(country, bban));

export const bicArb: fc.Arbitrary<string> = fc
  .tuple(chars(UPPER, 4, 4), chars(UPPER, 2, 2), chars(ALNUM, 2, 2), fc.option(chars(ALNUM, 3, 3)))
  .map(([bank, country, location, branch]) => `${bank}${country}${location}${branch ?? ''}`);

export const monetaryAmountArb: fc.Arbitrary<MonetaryAmount> = fc
  .tuple(currencyCodeArb, fc.bigInt({ min: -999_999_999_999n, max: 999_999_999_999n }))
  .map(([currency, minor]) => MonetaryAmount.ofMinorUnits(minor, currency));

const isoDateArb: fc.Arbitrary<string> = fc
  .date({ min: new Date('1970-01-01T00:00:00.000Z'), max: new Date('2100-12-31T00:00:00.000Z') })
  .filter((d) => !Number.isNaN(d.getTime()))
  .map((d) => d.toISOString().slice(0, 10));

export const balanceStatementArb: fc.Arbitrary<BalanceStatement> = fc
  .tuple(ibanArb, monetaryAmountArb, isoDateArb)
  .map(([iban, amount, date]) => BalanceStatement.of(iban, amount, date));

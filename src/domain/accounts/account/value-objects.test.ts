import { AccountId } from './account-id.js';
import { parseAccountStatus, ACCOUNT_STATUSES } from './account-status.js';
import { EmailAddress } from './email-address.js';
import { Money } from './money.js';
import { ValidationException } from '../../shared/errors.js';

describe('AccountId', () => {
  it('acepta ids no vacios y los compara por valor', () => {
    expect(AccountId.of('acc-1').equals(AccountId.of('acc-1'))).toBe(true);
    expect(AccountId.of('acc-1').equals(AccountId.of('acc-2'))).toBe(false);
    expect(AccountId.of('acc-1').equals('acc-1')).toBe(false);
    expect(`${AccountId.of('acc-1')}`).toBe('acc-1');
  });

  it('rechaza vacios y demasiado largos', () => {
    expect(() => AccountId.of('')).toThrow(ValidationException);
    expect(() => AccountId.of('   ')).toThrow(ValidationException);
    expect(() => AccountId.of('x'.repeat(129))).toThrow(ValidationException);
  });

  it('generate crea ids UUID distintos e inmutables', () => {
    const a = AccountId.generate();
    expect(a.value).toMatch(/^[0-9a-f-]{36}$/);
    expect(a.equals(AccountId.generate())).toBe(false);
    expect(Object.isFrozen(a)).toBe(true);
  });
});

describe('EmailAddress', () => {
  it('acepta correos validos', () => {
    const e = EmailAddress.of('jane@example.com');
    expect(e.value).toBe('jane@example.com');
    expect(e.equals(EmailAddress.of('jane@example.com'))).toBe(true);
    expect(e.equals(EmailAddress.of('other@example.com'))).toBe(false);
    expect(e.equals('jane@example.com')).toBe(false);
    expect(Object.isFrozen(e)).toBe(true);
  });

  it('rechaza formatos invalidos sin exponer el valor en el mensaje', () => {
    for (const raw of ['', 'no', 'a@b', '@x.com', 'a b@x.com', `${'a'.repeat(250)}@x.com`]) {
      expect(() => EmailAddress.of(raw)).toThrow(ValidationException);
    }
    expect(() => EmailAddress.of('secret-pii')).toThrow('Invalid email address');
  });
});

describe('Money', () => {
  it('acepta saldos no negativos y finitos', () => {
    expect(Money.of(0).amount).toBe(0);
    expect(Money.of(10.5).equals(Money.of(10.5))).toBe(true);
    expect(Money.of(1).equals(Money.of(2))).toBe(false);
    expect(Money.of(1).equals(1)).toBe(false);
    expect(Object.isFrozen(Money.of(1))).toBe(true);
  });

  it('rechaza negativos, NaN e infinitos', () => {
    expect(() => Money.of(-0.01)).toThrow(ValidationException);
    expect(() => Money.of(Number.NaN)).toThrow(ValidationException);
    expect(() => Money.of(Number.POSITIVE_INFINITY)).toThrow(ValidationException);
  });
});

describe('AccountStatus', () => {
  it('parsea los estados validos y rechaza el resto', () => {
    for (const s of ACCOUNT_STATUSES) expect(parseAccountStatus(s)).toBe(s);
    expect(() => parseAccountStatus('DELETED')).toThrow(ValidationException);
  });
});

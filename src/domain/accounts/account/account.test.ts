import * as fc from 'fast-check';
import { Account, type AccountSnapshot } from './account.js';
import { AccountDeleted, AccountOpened, AccountUpdated } from './account-events.js';
import { ValidationException } from '../../shared/errors.js';

const NOW = new Date('2026-03-04T05:06:07.000Z');
const open = (): Account =>
  Account.open(
    { holderName: 'Jane', email: 'jane@example.com', accountType: 'SAVINGS', initialBalance: 10 },
    NOW,
  );
const snapshot = (): AccountSnapshot => ({
  id: 'acc-1',
  holderName: 'Jane',
  email: 'jane@example.com',
  accountType: 'SAVINGS',
  balance: 10,
  status: 'ACTIVE',
  createdAt: '2026-01-01T00:00:00.000Z',
});

describe('Account.open', () => {
  it('crea ACTIVE con id UUID, createdAt y registra exactamente AccountOpened', () => {
    const account = open();
    expect(account.status).toBe('ACTIVE');
    expect(account.id.value).toMatch(/^[0-9a-f-]{36}$/);
    expect(account.createdAt).toBe('2026-03-04T05:06:07.000Z');
    const events = account.pullEvents();
    expect(events).toHaveLength(1);
    expect(events[0]).toBeInstanceOf(AccountOpened);
    expect(events[0].type).toBe('ACCOUNT_CREATED');
    expect(events[0].aggregateId).toBe(account.id.value);
    expect(events[0].occurredAt).toBe('2026-03-04T05:06:07.000Z');
  });

  it('usa la fecha actual por defecto', () => {
    const account = Account.open({
      holderName: 'Jane',
      email: 'jane@example.com',
      accountType: 'SAVINGS',
      initialBalance: 0,
    });
    expect(Number.isNaN(Date.parse(account.createdAt))).toBe(false);
  });

  it.each([
    ['holderName vacio', { holderName: ' ' }],
    ['holderName muy largo', { holderName: 'x'.repeat(121) }],
    ['email invalido', { email: 'nope' }],
    ['accountType vacio', { accountType: '' }],
    ['accountType muy largo', { accountType: 'x'.repeat(41) }],
    ['saldo negativo', { initialBalance: -1 }],
  ])('rechaza %s', (_name, override) => {
    expect(() =>
      Account.open({
        holderName: 'Jane',
        email: 'jane@example.com',
        accountType: 'SAVINGS',
        initialBalance: 1,
        ...override,
      }),
    ).toThrow(ValidationException);
  });
});

describe('Account.restore', () => {
  it('rehidrata sin registrar eventos y expone los getters', () => {
    const account = Account.restore(snapshot());
    expect(account.pullEvents()).toHaveLength(0);
    expect(account.id.value).toBe('acc-1');
    expect(account.holderName).toBe('Jane');
    expect(account.email.value).toBe('jane@example.com');
    expect(account.accountType).toBe('SAVINGS');
    expect(account.balance.amount).toBe(10);
    expect(account.status).toBe('ACTIVE');
    expect(account.createdAt).toBe('2026-01-01T00:00:00.000Z');
  });

  it('rechaza snapshots corruptos', () => {
    expect(() => Account.restore({ ...snapshot(), status: 'WAT' as never })).toThrow(
      ValidationException,
    );
    expect(() => Account.restore({ ...snapshot(), balance: -5 })).toThrow(ValidationException);
  });

  it('toSnapshot devuelve primitivos equivalentes (round-trip)', () => {
    expect(Account.restore(snapshot()).toSnapshot()).toEqual(snapshot());
  });
});

describe('Account.replace / apply / delete', () => {
  it('replace cambia todo, preserva id y createdAt y registra AccountUpdated', () => {
    const account = Account.restore(snapshot());
    account.replace(
      {
        holderName: 'New',
        email: 'n@x.com',
        accountType: 'CHECKING',
        balance: 5,
        status: 'FROZEN',
      },
      NOW,
    );
    expect(account.toSnapshot()).toEqual({
      id: 'acc-1',
      holderName: 'New',
      email: 'n@x.com',
      accountType: 'CHECKING',
      balance: 5,
      status: 'FROZEN',
      createdAt: '2026-01-01T00:00:00.000Z',
    });
    const events = account.pullEvents();
    expect(events).toHaveLength(1);
    expect(events[0]).toBeInstanceOf(AccountUpdated);
    expect(events[0].type).toBe('ACCOUNT_UPDATED');
  });

  it('apply solo cambia los campos presentes (incluye cambio de estado)', () => {
    const account = Account.restore(snapshot());
    account.apply({ status: 'FROZEN' });
    expect(account.status).toBe('FROZEN');
    expect(account.holderName).toBe('Jane');
    account.apply({ holderName: 'J2', email: 'j2@x.com', accountType: 'T', balance: 1 }, NOW);
    expect(account.toSnapshot()).toMatchObject({
      holderName: 'J2',
      email: 'j2@x.com',
      accountType: 'T',
      balance: 1,
      status: 'FROZEN',
    });
    expect(account.pullEvents().map((e) => e.type)).toEqual(['ACCOUNT_UPDATED', 'ACCOUNT_UPDATED']);
  });

  it('un cambio invalido no muta el agregado ni registra eventos (todo o nada)', () => {
    const account = Account.restore(snapshot());
    expect(() => account.apply({ holderName: 'ok', balance: -1 })).toThrow(ValidationException);
    expect(account.toSnapshot()).toEqual(snapshot());
    expect(account.pullEvents()).toHaveLength(0);
  });

  it('delete registra AccountDeleted', () => {
    const account = Account.restore(snapshot());
    account.delete(NOW);
    const events = account.pullEvents();
    expect(events[0]).toBeInstanceOf(AccountDeleted);
    expect(events[0].type).toBe('ACCOUNT_DELETED');
    account.delete();
    expect(account.pullEvents()).toHaveLength(1);
  });
});

describe('Account (propiedades)', () => {
  const snapshotArb: fc.Arbitrary<AccountSnapshot> = fc.record({
    id: fc.uuid(),
    holderName: fc.string({ minLength: 1, maxLength: 120 }).filter((s) => s.trim().length > 0),
    email: fc
      .tuple(fc.stringMatching(/^[a-z0-9]{1,20}$/), fc.stringMatching(/^[a-z]{1,10}$/))
      .map(([user, domain]) => `${user}@${domain}.com`),
    accountType: fc.constantFrom('SAVINGS', 'CHECKING', 'PAYROLL'),
    balance: fc.integer({ min: 0, max: 1_000_000 }).map((n) => n / 100),
    status: fc.constantFrom('ACTIVE' as const, 'FROZEN' as const, 'CLOSED' as const),
    createdAt: fc
      .date({ min: new Date('2000-01-01'), max: new Date('2100-01-01') })
      .filter((d) => !Number.isNaN(d.getTime()))
      .map((d) => d.toISOString()),
  });

  it('PBT round-trip: restore(snapshot).toSnapshot() === snapshot y sin eventos', () => {
    fc.assert(
      fc.property(snapshotArb, (s) => {
        const account = Account.restore(s);
        expect(account.toSnapshot()).toEqual(s);
        expect(account.pullEvents()).toHaveLength(0);
      }),
    );
  });

  it('PBT: open -> snapshot -> restore conserva el agregado (restore(snapshot(open(x))))', () => {
    fc.assert(
      fc.property(snapshotArb, (s) => {
        const opened = Account.open({
          holderName: s.holderName,
          email: s.email,
          accountType: s.accountType,
          initialBalance: s.balance,
        });
        const restored = Account.restore(opened.toSnapshot());
        expect(restored.toSnapshot()).toEqual(opened.toSnapshot());
      }),
    );
  });

  it('PBT invariante: ningun cambio aplicado deja el saldo negativo', () => {
    fc.assert(
      fc.property(snapshotArb, fc.double({ noNaN: true, min: -1000, max: 1000 }), (s, balance) => {
        const account = Account.restore(s);
        try {
          account.apply({ balance });
        } catch (e) {
          expect(e).toBeInstanceOf(ValidationException);
        }
        expect(account.balance.amount).toBeGreaterThanOrEqual(0);
      }),
    );
  });
});

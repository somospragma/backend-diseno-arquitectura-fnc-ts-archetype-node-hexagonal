import type { APIGatewayProxyEvent } from 'aws-lambda';
import { routeBian, type BianDeps } from './bian.handler.js';
import { matchBianRoute, BIAN_ROUTES } from './bian-routes.js';
import { toBianChannel } from './bian-events.js';
import { AccountNotFoundException } from '@domain/accounts/errors.js';
import { Account } from '@domain/accounts/account/account.js';
import {
  AccountOpened,
  AccountUpdated,
  AccountDeleted,
} from '@domain/accounts/account/account-events.js';
import type { CreateAccountInput } from '@domain/accounts/usecases/account-usecases.js';

const account = (status: 'ACTIVE' | 'FROZEN' = 'ACTIVE', balance = 10): Account =>
  Account.restore({
    id: 'acc-1',
    holderName: 'Jane',
    email: 'jane@example.com',
    accountType: 'PersonalCurrentAccount',
    balance,
    status,
    createdAt: '2026-01-01T00:00:00.000Z',
  });

function deps(overrides: Partial<Record<keyof BianDeps, unknown>> = {}): BianDeps {
  return {
    create: { execute: jest.fn(async () => account()) },
    get: { execute: jest.fn(async () => account()) },
    patch: { execute: jest.fn(async () => account('FROZEN')) },
    currency: 'USD',
    ...overrides,
  } as unknown as BianDeps;
}

function evt(method: string, path: string, body?: unknown): APIGatewayProxyEvent {
  return {
    httpMethod: method,
    path,
    body: body === undefined ? null : JSON.stringify(body),
    isBase64Encoded: false,
  } as unknown as APIGatewayProxyEvent;
}

const INITIATE = {
  CustomerReference: { ItemInventoryType: 'Jane' },
  AssociationReference: { ContactPoint: 'jane@example.com' },
  AccountType: { Currentaccounttypevalues: 'PersonalCurrentAccount' },
  AccountCurrency: 'USD',
  AccountBalance: { AssetHolding: '10.00', CreditDebitIndicator: 'CRDT' },
};

describe('matchBianRoute', () => {
  const op = (method: string, path: string): string | undefined =>
    matchBianRoute(method, path)?.route.operation;

  it('resuelve las 4 rutas con y sin el prefijo de montaje /bian/v14', () => {
    for (const prefix of ['', '/bian/v14']) {
      expect(op('POST', `${prefix}/CurrentAccount/Initiate`)).toBe('Initiate');
      expect(op('PUT', `${prefix}/CurrentAccount/a/Update`)).toBe('Update');
      expect(op('put', `${prefix}/CurrentAccount/a/Control`)).toBe('Control');
      expect(op('GET', `${prefix}/CurrentAccount/a/Retrieve`)).toBe('Retrieve');
    }
    expect(BIAN_ROUTES).toHaveLength(4);
  });

  it('decodifica el id y tolera secuencias % malformadas', () => {
    expect(matchBianRoute('GET', '/CurrentAccount/a%201/Retrieve')?.currentAccountId).toBe('a 1');
    expect(matchBianRoute('GET', '/CurrentAccount/a%E0%A4/Retrieve')?.currentAccountId).toBe(
      'a%E0%A4',
    );
    expect(matchBianRoute('POST', '/CurrentAccount/Initiate')?.currentAccountId).toBeUndefined();
  });

  it('no resuelve metodos o rutas fuera del CR', () => {
    expect(op('GET', '/CurrentAccount/Initiate')).toBeUndefined();
    expect(op('POST', '/CurrentAccount/a/Update')).toBeUndefined();
    expect(op('GET', '/CurrentAccount/a/Interest/1/Retrieve')).toBeUndefined();
    expect(op('GET', '/api/v1/accounts')).toBeUndefined();
  });
});

describe('routeBian', () => {
  it('Initiate -> 201 con propiedades BIAN y email enmascarado', async () => {
    const d = deps();
    const res = await routeBian(evt('POST', '/bian/v14/CurrentAccount/Initiate', INITIATE), d);
    expect(res.statusCode).toBe(201);
    const body = JSON.parse(res.body);
    expect(body.CurrentAccountNumber).toEqual({ Account: 'acc-1' });
    expect(body.AssociationReference.ContactPoint).toBe('****@example.com');
    expect(body.AccountStatus).toEqual({ Accountstatustypevalues: 'Enabled' });
    expect(body.AccountBalance.AssetHolding).toBe('10.00');
    expect(body.AccountCurrency).toBe('USD');
    expect(d.create.execute).toHaveBeenCalledWith({
      holderName: 'Jane',
      email: 'jane@example.com',
      accountType: 'PersonalCurrentAccount',
      initialBalance: 10,
    });
  });

  it('Initiate sin saldo usa 0', async () => {
    const d = deps();
    const withoutBalance = { ...INITIATE, AccountBalance: undefined };
    await routeBian(evt('POST', '/CurrentAccount/Initiate', withoutBalance), d);
    expect(d.create.execute).toHaveBeenCalledWith(expect.objectContaining({ initialBalance: 0 }));
  });

  it.each([
    ['falta CustomerReference', { ...INITIATE, CustomerReference: undefined }],
    ['falta ContactPoint', { ...INITIATE, AssociationReference: undefined }],
    ['falta AccountType', { ...INITIATE, AccountType: undefined }],
    ['falta AccountCurrency', { ...INITIATE, AccountCurrency: undefined }],
    ['moneda distinta a la del despliegue', { ...INITIATE, AccountCurrency: 'EUR' }],
    ['propiedad desconocida', { ...INITIATE, Foo: 1 }],
    ['tipo fuera del enum', { ...INITIATE, AccountType: { Currentaccounttypevalues: 1 } }],
    ['saldo con escala invalida', { ...INITIATE, AccountBalance: { AssetHolding: '1.001' } }],
  ])('Initiate invalido (%s) -> 400', async (_name, body) => {
    const d = deps();
    const res = await routeBian(evt('POST', '/CurrentAccount/Initiate', body), d);
    expect(res.statusCode).toBe(400);
    expect(d.create.execute).not.toHaveBeenCalled();
  });

  it('Initiate con saldo DBIT > 0 -> el dominio lo rechaza (400)', async () => {
    const create = { execute: jest.fn(async (input: CreateAccountInput) => Account.open(input)) };
    const debit = { AssetHolding: '5', CreditDebitIndicator: 'DBIT' };
    const body = { ...INITIATE, AccountBalance: debit };
    const res = await routeBian(evt('POST', '/CurrentAccount/Initiate', body), deps({ create }));
    expect(res.statusCode).toBe(400);
    expect(create.execute).toHaveBeenCalledWith(expect.objectContaining({ initialBalance: -5 }));
  });

  it('JSON invalido -> 400', async () => {
    const e = { ...evt('POST', '/CurrentAccount/Initiate'), body: '{' } as APIGatewayProxyEvent;
    expect((await routeBian(e, deps())).statusCode).toBe(400);
  });

  it('Update -> aplica solo lo presente (incluye estado y saldo)', async () => {
    const d = deps();
    const res = await routeBian(
      evt('PUT', '/CurrentAccount/acc-1/Update', {
        CustomerReference: { ItemInventoryType: 'New' },
        AssociationReference: { ContactPoint: 'n@x.com' },
        AccountType: { Currentaccounttypevalues: 'StandardCurrentAccount' },
        AccountBalance: { AssetHolding: '7.50' },
        AccountStatus: { Accountstatustypevalues: 'Disabled' },
      }),
      d,
    );
    expect(res.statusCode).toBe(200);
    expect(d.patch.execute).toHaveBeenCalledWith('acc-1', {
      holderName: 'New',
      email: 'n@x.com',
      accountType: 'StandardCurrentAccount',
      balance: 7.5,
      status: 'FROZEN',
    });
  });

  it('Update vacio -> parche vacio', async () => {
    const d = deps();
    await routeBian(evt('PUT', '/CurrentAccount/acc-1/Update', {}), d);
    expect(d.patch.execute).toHaveBeenCalledWith('acc-1', {});
  });

  it('Update con moneda distinta -> 400', async () => {
    const res = await routeBian(
      evt('PUT', '/CurrentAccount/acc-1/Update', { AccountCurrency: 'EUR' }),
      deps(),
    );
    expect(res.statusCode).toBe(400);
  });

  it('Control -> cambia el estado (Disabled -> FROZEN)', async () => {
    const d = deps();
    const res = await routeBian(
      evt('PUT', '/CurrentAccount/acc-1/Control', {
        AccountStatus: { Accountstatustypevalues: 'Disabled' },
      }),
      d,
    );
    expect(res.statusCode).toBe(200);
    expect(JSON.parse(res.body).AccountStatus).toEqual({ Accountstatustypevalues: 'Disabled' });
    expect(d.patch.execute).toHaveBeenCalledWith('acc-1', { status: 'FROZEN' });
  });

  it('Control sin AccountStatus -> 400; estado BIAN no soportado -> 422', async () => {
    const missing = await routeBian(evt('PUT', '/CurrentAccount/a/Control', {}), deps());
    expect(missing.statusCode).toBe(400);
    const res = await routeBian(
      evt('PUT', '/CurrentAccount/a/Control', {
        AccountStatus: { Accountstatustypevalues: 'Pending' },
      }),
      deps(),
    );
    expect(res.statusCode).toBe(422);
    expect(JSON.parse(res.body).code).toBe('ACC-422-010');
  });

  it('Retrieve -> 200; inexistente -> 404 problem+json', async () => {
    const d = deps();
    const res = await routeBian(evt('GET', '/bian/v14/CurrentAccount/acc-1/Retrieve'), d);
    expect(res.statusCode).toBe(200);
    expect(d.get.execute).toHaveBeenCalledWith('acc-1');
    const absent = deps({
      get: {
        execute: jest.fn(async () => {
          throw new AccountNotFoundException('x');
        }),
      },
    });
    const notFound = await routeBian(evt('GET', '/CurrentAccount/x/Retrieve'), absent);
    expect(notFound.statusCode).toBe(404);
    expect(notFound.headers?.['Content-Type']).toContain('application/problem+json');
  });

  it('Retrieve de cuenta CLOSED con decimales -> Deleted y escala de la moneda', async () => {
    const closed = Account.restore({ ...account().toSnapshot(), status: 'CLOSED', balance: 3.5 });
    const res = await routeBian(
      evt('GET', '/CurrentAccount/acc-1/Retrieve'),
      deps({ get: { execute: jest.fn(async () => closed) } }),
    );
    const body = JSON.parse(res.body);
    expect(body.AccountStatus.Accountstatustypevalues).toBe('Deleted');
    expect(body.AccountBalance.AssetHolding).toBe('3.50');
  });

  it('ruta fuera del CR -> 404 y error tecnico -> 500 sin detalle', async () => {
    expect((await routeBian(evt('GET', '/nope'), deps())).statusCode).toBe(404);
    const boom = deps({
      get: {
        execute: jest.fn(async () => {
          throw new Error('db host leak');
        }),
      },
    });
    const res = await routeBian(evt('GET', '/CurrentAccount/a/Retrieve'), boom);
    expect(res.statusCode).toBe(500);
    expect(res.body).not.toContain('db host leak');
  });

  it('moneda de despliegue invalida -> 400', async () => {
    const invalid = deps({ currency: 'ZZZ' });
    const res = await routeBian(evt('GET', '/CurrentAccount/a/Retrieve'), invalid);
    expect(res.statusCode).toBe(400);
  });
});

describe('toBianChannel', () => {
  it('AccountOpened -> Created, AccountUpdated -> Updated, AccountDeleted -> sin canal', () => {
    const now = new Date();
    expect(toBianChannel(new AccountOpened('a', now))).toBe('CurrentAccountFacility/Created');
    expect(toBianChannel(new AccountUpdated('a', now))).toBe('CurrentAccountFacility/Updated');
    expect(toBianChannel(new AccountDeleted('a', now))).toBeUndefined();
  });
});

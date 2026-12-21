import {
  CreateAccountUseCase,
  GetAccountUseCase,
  UpdateAccountUseCase,
  PatchAccountUseCase,
  DeleteAccountUseCase,
  SearchAccountsUseCase,
} from './account-usecases.js';
import { AccountNotFoundException } from '../errors.js';
import { ValidationException } from '../../shared/errors.js';
import type { IAccountRepository } from '../ports/account-repository.js';
import type { IEventPublisher } from '../ports/messaging.js';
import { Account } from '../account/account.js';

function makeRepo(overrides: Partial<IAccountRepository> = {}): IAccountRepository {
  return {
    save: jest.fn(async (a: Account) => a),
    findById: jest.fn(async () => null),
    deleteById: jest.fn(async () => undefined),
    search: jest.fn(async () => []),
    ...overrides,
  };
}

function makePublisher(): IEventPublisher & { publish: jest.Mock } {
  return { publish: jest.fn(async () => undefined) };
}

const sample = (id = 'acc-1'): Account =>
  Account.restore({
    id,
    holderName: 'Jane',
    email: 'jane@example.com',
    accountType: 'SAVINGS',
    balance: 10,
    status: 'ACTIVE',
    createdAt: '2026-01-01T00:00:00.000Z',
  });

const types = (publisher: { publish: jest.Mock }): string[] =>
  publisher.publish.mock.calls.map(([event]) => event.type);

describe('CreateAccountUseCase', () => {
  it('crea con estado ACTIVE, id y createdAt, y publica ACCOUNT_CREATED tras guardar', async () => {
    const repo = makeRepo();
    const events = makePublisher();
    const out = await new CreateAccountUseCase(repo, events).execute({
      holderName: 'Jane',
      email: 'jane@example.com',
      accountType: 'SAVINGS',
      initialBalance: 0,
    });
    expect(out.id.value).toBeTruthy();
    expect(out.status).toBe('ACTIVE');
    expect(out.createdAt).toBeTruthy();
    expect(repo.save).toHaveBeenCalled();
    expect(types(events)).toEqual(['ACCOUNT_CREATED']);
    const saveOrder = (repo.save as jest.Mock).mock.invocationCallOrder[0];
    expect(saveOrder).toBeLessThan(events.publish.mock.invocationCallOrder[0]);
  });

  it('rechaza datos invalidos sin guardar ni publicar', async () => {
    const repo = makeRepo();
    const events = makePublisher();
    await expect(
      new CreateAccountUseCase(repo, events).execute({
        holderName: 'Jane',
        email: 'not-an-email',
        accountType: 'SAVINGS',
        initialBalance: 0,
      }),
    ).rejects.toBeInstanceOf(ValidationException);
    expect(repo.save).not.toHaveBeenCalled();
    expect(events.publish).not.toHaveBeenCalled();
  });

  it('no publica si guardar falla', async () => {
    const repo = makeRepo({
      save: jest.fn(async () => {
        throw new Error('db down');
      }),
    });
    const events = makePublisher();
    await expect(
      new CreateAccountUseCase(repo, events).execute({
        holderName: 'Jane',
        email: 'jane@example.com',
        accountType: 'SAVINGS',
        initialBalance: 1,
      }),
    ).rejects.toThrow('db down');
    expect(events.publish).not.toHaveBeenCalled();
  });
});

describe('GetAccountUseCase', () => {
  it('retorna la cuenta si existe', async () => {
    const repo = makeRepo({ findById: jest.fn(async () => sample()) });
    expect((await new GetAccountUseCase(repo).execute('acc-1')).id.value).toBe('acc-1');
  });

  it('lanza 404 si no existe', async () => {
    await expect(new GetAccountUseCase(makeRepo()).execute('x')).rejects.toBeInstanceOf(
      AccountNotFoundException,
    );
  });

  it('rechaza un id vacio como validacion', async () => {
    await expect(new GetAccountUseCase(makeRepo()).execute(' ')).rejects.toBeInstanceOf(
      ValidationException,
    );
  });
});

describe('UpdateAccountUseCase', () => {
  it('preserva id y createdAt del existente y publica ACCOUNT_UPDATED', async () => {
    const existing = sample();
    const repo = makeRepo({ findById: jest.fn(async () => existing) });
    const events = makePublisher();
    const out = await new UpdateAccountUseCase(repo, events).execute('acc-1', {
      holderName: 'New',
      email: 'n@x.com',
      accountType: 'CHECKING',
      balance: 5,
      status: 'FROZEN',
    });
    expect(out.id.value).toBe('acc-1');
    expect(out.createdAt).toBe('2026-01-01T00:00:00.000Z');
    expect(out.holderName).toBe('New');
    expect(types(events)).toEqual(['ACCOUNT_UPDATED']);
  });

  it('lanza 404 si no existe', async () => {
    await expect(
      new UpdateAccountUseCase(makeRepo(), makePublisher()).execute('x', {
        holderName: 'a',
        email: 'a@a.com',
        accountType: 'S',
        balance: 0,
        status: 'ACTIVE',
      }),
    ).rejects.toBeInstanceOf(AccountNotFoundException);
  });
});

describe('PatchAccountUseCase', () => {
  it('aplica solo campos presentes y publica ACCOUNT_UPDATED', async () => {
    const repo = makeRepo({ findById: jest.fn(async () => sample()) });
    const events = makePublisher();
    const out = await new PatchAccountUseCase(repo, events).execute('acc-1', { status: 'FROZEN' });
    expect(out.status).toBe('FROZEN');
    expect(out.holderName).toBe('Jane');
    expect(types(events)).toEqual(['ACCOUNT_UPDATED']);
  });

  it('lanza 404 si no existe', async () => {
    await expect(
      new PatchAccountUseCase(makeRepo(), makePublisher()).execute('x', {}),
    ).rejects.toBeInstanceOf(AccountNotFoundException);
  });
});

describe('DeleteAccountUseCase', () => {
  it('borra si existe y publica ACCOUNT_DELETED despues de borrar', async () => {
    const repo = makeRepo({ findById: jest.fn(async () => sample()) });
    const events = makePublisher();
    await new DeleteAccountUseCase(repo, events).execute('acc-1');
    expect(repo.deleteById).toHaveBeenCalledTimes(1);
    expect(types(events)).toEqual(['ACCOUNT_DELETED']);
    const deleteOrder = (repo.deleteById as jest.Mock).mock.invocationCallOrder[0];
    expect(deleteOrder).toBeLessThan(events.publish.mock.invocationCallOrder[0]);
  });

  it('lanza 404 y no borra ni publica si no existe', async () => {
    const repo = makeRepo();
    const events = makePublisher();
    await expect(new DeleteAccountUseCase(repo, events).execute('x')).rejects.toBeInstanceOf(
      AccountNotFoundException,
    );
    expect(repo.deleteById).not.toHaveBeenCalled();
    expect(events.publish).not.toHaveBeenCalled();
  });
});

describe('SearchAccountsUseCase', () => {
  it('aplica tope duro de 100', async () => {
    const repo = makeRepo({ search: jest.fn(async () => [sample()]) });
    await new SearchAccountsUseCase(repo).execute({ status: 'ACTIVE' }, 9999);
    expect(repo.search).toHaveBeenCalledWith({ status: 'ACTIVE' }, 100);
  });

  it('aplica minimo de 1', async () => {
    const repo = makeRepo();
    await new SearchAccountsUseCase(repo).execute({}, -5);
    expect(repo.search).toHaveBeenCalledWith({}, 1);
  });

  it('usa 20 por defecto', async () => {
    const repo = makeRepo({ search: jest.fn(async () => []) });
    await new SearchAccountsUseCase(repo).execute({});
    expect(repo.search).toHaveBeenCalledWith({}, 20);
  });
});

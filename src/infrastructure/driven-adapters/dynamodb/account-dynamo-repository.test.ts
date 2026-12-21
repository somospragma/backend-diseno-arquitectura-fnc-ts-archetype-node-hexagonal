import { mockClient } from 'aws-sdk-client-mock';
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import {
  DynamoDBDocumentClient,
  GetCommand,
  PutCommand,
  DeleteCommand,
  QueryCommand,
} from '@aws-sdk/lib-dynamodb';
import { AccountDynamoRepository } from './account-dynamo-repository.js';
import { TechnicalException } from '@domain/shared/errors.js';
import { Account, type AccountSnapshot } from '@domain/accounts/account/account.js';
import { AccountId } from '@domain/accounts/account/account-id.js';

const ddbMock = mockClient(DynamoDBDocumentClient);
// El doc client se construye desde un base client REAL (no hace red al construir);
// aws-sdk-client-mock intercepta los comandos, por lo que nunca sale trafico.
const doc = DynamoDBDocumentClient.from(new DynamoDBClient({ region: 'us-east-1' }));
const repo = new AccountDynamoRepository(doc, 'accounts');

const snapshot: AccountSnapshot = {
  id: 'acc-1',
  holderName: 'Jane',
  email: 'j@x.com',
  accountType: 'SAVINGS',
  balance: 10,
  status: 'ACTIVE',
  createdAt: '2026-01-01T00:00:00.000Z',
};
const acc = Account.restore(snapshot);

beforeEach(() => ddbMock.reset());

describe('AccountDynamoRepository', () => {
  it('save hace PutItem con el snapshot y retorna la cuenta', async () => {
    ddbMock.on(PutCommand).resolves({});
    expect(await repo.save(acc)).toBe(acc);
    expect(ddbMock.commandCalls(PutCommand)[0].args[0].input.Item).toEqual(snapshot);
  });

  it('findById rehidrata la cuenta (sin eventos) o retorna null', async () => {
    ddbMock.on(GetCommand).resolves({ Item: snapshot });
    const found = await repo.findById(AccountId.of('acc-1'));
    expect(found?.id.value).toBe('acc-1');
    expect(found?.pullEvents()).toHaveLength(0);
    ddbMock.on(GetCommand).resolves({});
    expect(await repo.findById(AccountId.of('x'))).toBeNull();
  });

  it('deleteById hace DeleteItem por clave', async () => {
    ddbMock.on(DeleteCommand).resolves({});
    await expect(repo.deleteById(AccountId.of('acc-1'))).resolves.toBeUndefined();
    expect(ddbMock.commandCalls(DeleteCommand)[0].args[0].input.Key).toEqual({ id: 'acc-1' });
  });

  it('search usa QueryCommand (NUNCA Scan) con Limit y rehidrata cuentas', async () => {
    ddbMock.on(QueryCommand).resolves({ Items: [snapshot] });
    const out = await repo.search(
      { status: 'ACTIVE', accountType: 'SAVINGS', holderName: 'Jane' },
      10,
    );
    expect(out).toHaveLength(1);
    expect(out[0]).toBeInstanceOf(Account);
    const call = ddbMock.commandCalls(QueryCommand)[0];
    expect(call.args[0].input.Limit).toBe(10);
    expect(call.args[0].input.KeyConditionExpression).toContain('#st = :st');
    expect(call.args[0].input.FilterExpression).toBe('#at = :at AND #hn = :hn');
  });

  it('search sin items ni status usa ACTIVE y devuelve lista vacia', async () => {
    ddbMock.on(QueryCommand).resolves({});
    expect(await repo.search({}, 5)).toEqual([]);
    const input = ddbMock.commandCalls(QueryCommand)[0].args[0].input;
    expect(input.ExpressionAttributeValues).toEqual({ ':st': 'ACTIVE' });
    expect(input.FilterExpression).toBeUndefined();
  });

  it('mapea fallos del SDK a TechnicalException', async () => {
    ddbMock.on(GetCommand).rejects(new Error('ddb down'));
    ddbMock.on(PutCommand).rejects(new Error('ddb down'));
    ddbMock.on(DeleteCommand).rejects(new Error('ddb down'));
    ddbMock.on(QueryCommand).rejects(new Error('ddb down'));
    await expect(repo.findById(AccountId.of('x'))).rejects.toBeInstanceOf(TechnicalException);
    await expect(repo.save(acc)).rejects.toBeInstanceOf(TechnicalException);
    await expect(repo.deleteById(AccountId.of('x'))).rejects.toBeInstanceOf(TechnicalException);
    await expect(repo.search({}, 5)).rejects.toBeInstanceOf(TechnicalException);
  });
});

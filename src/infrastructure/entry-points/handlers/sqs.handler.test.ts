import type { SQSEvent, SQSRecord } from 'aws-lambda';
import { processSqsBatch } from './sqs.handler.js';
import type { IIdempotencyStore } from '@domain/accounts/ports/messaging.js';

function rec(id: string, body = '{}'): SQSRecord {
  return { messageId: id, body } as unknown as SQSRecord;
}
function event(...ids: string[]): SQSEvent {
  return { Records: ids.map((i) => rec(i)) } as SQSEvent;
}
function inMemoryStore(): IIdempotencyStore & { seen: Set<string> } {
  const seen = new Set<string>();
  return {
    seen,
    markIfFirst: async (k) => (seen.has(k) ? false : (seen.add(k), true)),
    isMarked: async (k) => seen.has(k),
  };
}

describe('processSqsBatch', () => {
  it('un record veneno no tumba el batch; se reporta en batchItemFailures', async () => {
    const store = inMemoryStore();
    const process = jest.fn(async (r: SQSRecord) => {
      if (r.messageId === 'bad') throw new Error('boom');
    });
    const res = await processSqsBatch(event('1', 'bad', '3'), { idempotencyStore: store, process });
    expect(res.batchItemFailures).toEqual([{ itemIdentifier: 'bad' }]);
    expect(process).toHaveBeenCalledTimes(3);
  });

  it('mensaje duplicado se ignora (idempotencia) y no reprocesa', async () => {
    const store = inMemoryStore();
    const process = jest.fn(async () => undefined);
    await processSqsBatch(event('dup'), { idempotencyStore: store, process });
    await processSqsBatch(event('dup'), { idempotencyStore: store, process });
    expect(process).toHaveBeenCalledTimes(1);
  });

  it('un fallo no registra la clave: el reintento vuelve a procesar (no se pierde)', async () => {
    const store = inMemoryStore();
    const process = jest
      .fn<Promise<void>, [SQSRecord]>()
      .mockRejectedValueOnce(new Error('dependencia caida'))
      .mockResolvedValue(undefined);
    const first = await processSqsBatch(event('m1'), { idempotencyStore: store, process });
    expect(first.batchItemFailures).toEqual([{ itemIdentifier: 'm1' }]);
    expect(store.seen.has('sqs:m1')).toBe(false);
    const retry = await processSqsBatch(event('m1'), { idempotencyStore: store, process });
    expect(retry.batchItemFailures).toHaveLength(0);
    expect(process).toHaveBeenCalledTimes(2);
    expect(store.seen.has('sqs:m1')).toBe(true);
  });
  it('batch todo OK -> sin fallos', async () => {
    const res = await processSqsBatch(event('1', '2'), {
      idempotencyStore: inMemoryStore(),
      process: jest.fn(async () => undefined),
    });
    expect(res.batchItemFailures).toHaveLength(0);
  });
});

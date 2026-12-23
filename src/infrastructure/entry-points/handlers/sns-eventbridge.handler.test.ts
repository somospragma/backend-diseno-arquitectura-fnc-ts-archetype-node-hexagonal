import type { SNSEvent, SNSEventRecord, EventBridgeEvent } from 'aws-lambda';
import { processSnsEvent } from './sns.handler.js';
import { processEventBridge } from './eventbridge.handler.js';
import type { IIdempotencyStore } from '@domain/accounts/ports/messaging.js';

function inMemoryStore(): IIdempotencyStore & { seen: Set<string> } {
  const seen = new Set<string>();
  return {
    seen,
    markIfFirst: async (k) => (seen.has(k) ? false : (seen.add(k), true)),
    isMarked: async (k) => seen.has(k),
  };
}
function snsRec(id: string): SNSEventRecord {
  return { Sns: { MessageId: id, Message: '{}' } } as unknown as SNSEventRecord;
}

describe('processSnsEvent', () => {
  it('procesa e ignora duplicados por MessageId', async () => {
    const store = inMemoryStore();
    const process = jest.fn(async () => undefined);
    const ev = { Records: [snsRec('m1'), snsRec('m1'), snsRec('m2')] } as SNSEvent;
    await processSnsEvent(ev, { idempotencyStore: store, process });
    expect(process).toHaveBeenCalledTimes(2); // m1 una vez, m2 una vez
  });
});

describe('processEventBridge', () => {
  const ev = (id: string): EventBridgeEvent<string, unknown> =>
    ({ id, 'detail-type': 'ACCOUNT_CREATED', detail: {} }) as unknown as EventBridgeEvent<
      string,
      unknown
    >;

  it('procesa evento nuevo', async () => {
    const process = jest.fn(async () => undefined);
    await processEventBridge(ev('e1'), { idempotencyStore: inMemoryStore(), process });
    expect(process).toHaveBeenCalledTimes(1);
  });

  it('un fallo no registra la clave: el reintento vuelve a procesar', async () => {
    const store = inMemoryStore();
    const process = jest
      .fn<Promise<void>, [EventBridgeEvent<string, unknown>]>()
      .mockRejectedValueOnce(new Error('boom'))
      .mockResolvedValue(undefined);
    await expect(
      processEventBridge(ev('e9'), { idempotencyStore: store, process }),
    ).rejects.toThrow('boom');
    expect(store.seen.has('eb:e9')).toBe(false);
    await processEventBridge(ev('e9'), { idempotencyStore: store, process });
    expect(process).toHaveBeenCalledTimes(2);
  });
  it('ignora evento duplicado por id', async () => {
    const store = inMemoryStore();
    const process = jest.fn(async () => undefined);
    await processEventBridge(ev('e1'), { idempotencyStore: store, process });
    await processEventBridge(ev('e1'), { idempotencyStore: store, process });
    expect(process).toHaveBeenCalledTimes(1);
  });
});

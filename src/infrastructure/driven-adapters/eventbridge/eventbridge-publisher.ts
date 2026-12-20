import { EventBridgeClient, PutEventsCommand } from '@aws-sdk/client-eventbridge';
import type { DomainEvent } from '@domain/shared/domain-event.js';
import { toEventMessage } from '@infrastructure/helpers/event-message.js';
import { TechnicalException } from '@domain/shared/errors.js';
import type { IEventPublisher } from '@domain/accounts/ports/messaging.js';


/**
 * Publisher de eventos de dominio a un bus EventBridge. Esquema versionado en el
 * detail; DetailType estable por tipo de evento. Traduce el fallo tecnico.
 */
export class EventBridgePublisher implements IEventPublisher {
  constructor(
    private readonly client: EventBridgeClient,
    private readonly busName: string,
    private readonly source = 'pragma.accounts',
  ) {}

  async publish(event: DomainEvent): Promise<void> {
    try {
      const res = await this.client.send(
        new PutEventsCommand({
          Entries: [
            {
              EventBusName: this.busName,
              Source: this.source,
              DetailType: event.type,
              Detail: JSON.stringify(toEventMessage(event)),
            },
          ],
        }),
      );
      if ((res.FailedEntryCount ?? 0) > 0) {
        throw new TechnicalException('ACC-500-004', 'EventBridge put failed entries');
      }
    } catch (e) {
      if (e instanceof TechnicalException) throw e;
      throw new TechnicalException('ACC-500-004', 'EventBridge publish failed', e);
    }
  }
}

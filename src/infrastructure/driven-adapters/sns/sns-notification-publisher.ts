import { SNSClient, PublishCommand } from '@aws-sdk/client-sns';
import type { DomainEvent } from '@domain/shared/domain-event.js';
import { toEventMessage } from '@infrastructure/helpers/event-message.js';
import { TechnicalException } from '@domain/shared/errors.js';
import type { INotificationPublisher } from '@domain/accounts/ports/messaging.js';


/**
 * Publisher de notificaciones fan-out a SNS. Adjunta el esquema versionado como
 * message attribute (MSG-O-004) y traduce el fallo tecnico sin propagarlo crudo.
 */
export class SnsNotificationPublisher implements INotificationPublisher {
  constructor(
    private readonly sns: SNSClient,
    private readonly topicArn: string,
  ) {}

  async notify(event: DomainEvent): Promise<void> {
    try {
      await this.sns.send(
        new PublishCommand({
          TopicArn: this.topicArn,
          Message: JSON.stringify(toEventMessage(event)),
          MessageAttributes: {
            schemaVersion: { DataType: 'String', StringValue: event.schemaVersion },
            eventType: { DataType: 'String', StringValue: event.type },
          },
        }),
      );
    } catch (e) {
      throw new TechnicalException('ACC-500-003', 'SNS publish failed', e);
    }
  }
}

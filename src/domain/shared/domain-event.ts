/** Contrato de un evento de dominio (inmutable). */
export interface DomainEvent {
  readonly eventId: string;
  /** ISO-8601. */
  readonly occurredAt: string;
  /** Id (string) del agregado que origino el evento. */
  readonly aggregateId: string;
  /** Tipo estable (contrato de mensajeria; no cambiar sin versionar). */
  readonly type: string;
  readonly schemaVersion: string;
}

/** Base de eventos concretos: genera eventId y fija schemaVersion. */
export abstract class BaseDomainEvent implements DomainEvent {
  readonly eventId: string;
  readonly occurredAt: string;
  readonly schemaVersion: string = '1';
  abstract readonly type: string;

  protected constructor(
    readonly aggregateId: string,
    occurredAt: Date,
  ) {
    this.eventId = crypto.randomUUID();
    this.occurredAt = occurredAt.toISOString();
  }
}

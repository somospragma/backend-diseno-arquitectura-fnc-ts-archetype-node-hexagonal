import type { DomainEvent } from '../../shared/domain-event.js';

/** Puerto para publicar notificaciones fan-out (SNS). */
export interface INotificationPublisher {
  notify(event: DomainEvent): Promise<void>;
}

/** Puerto para publicar eventos de dominio a un bus (EventBridge). */
export interface IEventPublisher {
  publish(event: DomainEvent): Promise<void>;
}

/**
 * Puerto de idempotencia (SRV-O-002) para entregas at-least-once (SQS/SNS/EventBridge):
 * el consumidor consulta isMarked, procesa y solo tras el exito registra con markIfFirst.
 * El TTL acota la ventana de deduplicacion.
 */
export interface IIdempotencyStore {
  /** Registra la clave de forma atomica; true solo la primera vez. Llamar DESPUES del efecto. */
  markIfFirst(key: string, ttlSeconds: number): Promise<boolean>;
  /**
   * Consulta si la clave ya esta registrada, SIN registrarla. Los consumidores consultan,
   * procesan y solo entonces registran: marcar antes hace que un fallo se vea como duplicado.
   */
  isMarked(key: string): Promise<boolean>;
}

import type { DomainEvent } from './domain-event.js';

/**
 * Base de raices de agregado: acumula eventos de dominio de forma privada. Los
 * metodos de negocio los registran con `record`; el caso de uso los extrae con
 * `pullEvents()` tras guardar con exito (devuelve copia inmutable y limpia).
 */
export abstract class AggregateRoot {
  private pending: DomainEvent[] = [];

  protected record(event: DomainEvent): void {
    this.pending.push(event);
  }

  pullEvents(): readonly DomainEvent[] {
    const out = Object.freeze([...this.pending]);
    this.pending = [];
    return out;
  }
}

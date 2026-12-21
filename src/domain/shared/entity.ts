import type { ValueObject } from './value-object.js';

/**
 * Entidad interna de un agregado (igualdad por identidad). Las entidades internas
 * no son accesibles fuera del paquete de su agregado ni tienen repositorio propio.
 */
export abstract class Entity<TId extends ValueObject> {
  protected constructor(readonly id: TId) {}

  equals(other: unknown): boolean {
    return other instanceof Entity && this.id.equals(other.id);
  }
}

/**
 * Marcador de value object (DDD): inmutable, autovalidado al construir e igual
 * por valor. Las implementaciones deben llamar `Object.freeze(this)` al final del
 * constructor y no exponer setters.
 */
export interface ValueObject {
  equals(other: unknown): boolean;
}

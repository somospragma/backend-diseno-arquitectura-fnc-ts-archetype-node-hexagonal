/**
 * Jerarquia de errores de dominio (shared kernel). Los handlers los traducen a
 * estados HTTP / respuestas (RFC 7807-like). El dominio nunca conoce codigos HTTP.
 */
export abstract class DomainException extends Error {
  abstract readonly code: string;
  protected constructor(message: string) {
    super(message);
    this.name = new.target.name;
  }
}

/** Error de negocio (mapeable a 4xx). */
export class BusinessException extends DomainException {
  readonly code: string;
  constructor(code: string, message: string) {
    super(message);
    this.code = code;
  }
}

/** Error tecnico (mapeable a 5xx); nunca expone detalle interno al cliente. */
export class TechnicalException extends DomainException {
  readonly code: string;
  readonly cause?: unknown;
  constructor(code: string, message: string, cause?: unknown) {
    super(message);
    this.code = code;
    this.cause = cause;
  }
}

/** Codigo del catalogo para invariantes de dominio / value objects invalidos. */
export const VALIDATION_ERROR_CODE = 'ACC-400-002';

/**
 * Violacion de una invariante al construir un value object o un agregado.
 * Se traduce a 400 (es una DomainException que no es Business ni Technical).
 * El mensaje NUNCA debe incluir datos sensibles (PII) del valor rechazado.
 */
export class ValidationException extends DomainException {
  readonly code: string;
  constructor(message: string, code: string = VALIDATION_ERROR_CODE) {
    super(message);
    this.code = code;
  }
}

import type { BalanceStatement } from '@domain/accounts/balance-statement.js';
import type { IBalanceStatementGateway } from '@domain/accounts/ports/balance-statement-gateway.js';
import { TechnicalException } from '@domain/shared/errors.js';
import { toCamt053Xml } from './camt053-mapper.js';
import { loadCamt053Version, type Camt053Version } from './camt053-version.js';

export interface Camt053Message {
  messageId: string;
  xml: string;
}

/** Destino del mensaje (S3, SQS, SFTP...). Lo cablea la composicion. */
export type Camt053Sink = (message: Camt053Message) => Promise<void>;

/**
 * [Perfil ISO 20022] Adapter del puerto IBalanceStatementGateway: serializa el
 * estado de saldo como camt.053 (version 13 por defecto, 08 soportada; ver
 * `ISO20022_CAMT053_VERSION`) y lo entrega al sink configurado.
 */
export class Iso20022BalanceStatementGateway implements IBalanceStatementGateway {
  constructor(
    private readonly sink: Camt053Sink,
    private readonly clock: () => Date = () => new Date(),
    private readonly newId: () => string = () => crypto.randomUUID().replace(/-/g, ''),
    /** Fail-fast: si no se inyecta, se lee y valida `ISO20022_CAMT053_VERSION` al construir. */
    private readonly version: Camt053Version = loadCamt053Version(),
  ) {}

  async emit(statement: BalanceStatement): Promise<void> {
    const messageId = this.newId();
    const xml = toCamt053Xml(
      statement,
      { messageId, createdAt: this.clock(), statementId: this.newId() },
      this.version,
    );
    try {
      await this.sink({ messageId, xml });
    } catch (e) {
      throw new TechnicalException('ACC-500-005', 'camt.053 emit failed', e);
    }
  }
}

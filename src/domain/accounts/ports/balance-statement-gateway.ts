import type { BalanceStatement } from '../balance-statement.js';

/** [Perfil ISO 20022] Puerto de salida: emitir el estado de saldo de una cuenta. */
export interface IBalanceStatementGateway {
  emit(statement: BalanceStatement): Promise<void>;
}

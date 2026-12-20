import type { Account } from '../account/account.js';
import type { AccountId } from '../account/account-id.js';
import type { AccountSearchCriteria } from '../account-search-criteria.js';

/**
 * Puerto de salida de persistencia: un repositorio por agregado raiz. Recibe y
 * devuelve `Account`. El adapter (DynamoDB, etc.) lo implementa en infraestructura.
 * Acceso por clave; nunca full scan sin tope.
 */
export interface IAccountRepository {
  save(account: Account): Promise<Account>;
  findById(id: AccountId): Promise<Account | null>;
  deleteById(id: AccountId): Promise<void>;
  /** Busqueda por criterios, con tope de resultados. */
  search(criteria: AccountSearchCriteria, limit: number): Promise<Account[]>;
}

import { Account } from '../account/account.js';
import type { AccountPatch, AccountReplacement } from '../account/account.js';
import { AccountId } from '../account/account-id.js';
import type { DomainEvent } from '../../shared/domain-event.js';
import type { AccountSearchCriteria } from '../account-search-criteria.js';
import { AccountNotFoundException } from '../errors.js';
import type { IAccountRepository } from '../ports/account-repository.js';
import type { IEventPublisher } from '../ports/messaging.js';

/**
 * Casos de uso de cuentas. Clases planas framework-free: sin imports de AWS,
 * infra ni handlers. Reciben los puertos por constructor (inyeccion). La capa de
 * composicion (application) los cablea con los adapters concretos.
 *
 * Eventos: el agregado los registra; el caso de uso guarda y DESPUES entrega
 * `pullEvents()` al puerto de publicacion. Brecha MSG-BP-005: no hay outbox en el
 * arquetipo, asi que guardar y publicar no son atomicos (ver REPORTE-DDD.md).
 */
export interface CreateAccountInput {
  holderName: string;
  email: string;
  accountType: string;
  initialBalance: number;
}

const MAX_LIMIT = 100;

async function publishAll(
  publisher: IEventPublisher,
  events: readonly DomainEvent[],
): Promise<void> {
  for (const event of events) {
    await publisher.publish(event);
  }
}

async function loadOrFail(repo: IAccountRepository, rawId: string): Promise<Account> {
  const found = await repo.findById(AccountId.of(rawId));
  if (!found) {
    throw new AccountNotFoundException(rawId);
  }
  return found;
}

export class CreateAccountUseCase {
  constructor(
    private readonly repo: IAccountRepository,
    private readonly events: IEventPublisher,
  ) {}

  async execute(input: CreateAccountInput): Promise<Account> {
    const account = Account.open(input);
    const saved = await this.repo.save(account);
    await publishAll(this.events, account.pullEvents());
    return saved;
  }
}

export class GetAccountUseCase {
  constructor(private readonly repo: IAccountRepository) {}

  async execute(id: string): Promise<Account> {
    return loadOrFail(this.repo, id);
  }
}

export class UpdateAccountUseCase {
  constructor(
    private readonly repo: IAccountRepository,
    private readonly events: IEventPublisher,
  ) {}

  /** Reemplazo total (PUT), idempotente. Preserva id y createdAt del existente. */
  async execute(id: string, replacement: AccountReplacement): Promise<Account> {
    const account = await loadOrFail(this.repo, id);
    account.replace(replacement);
    const saved = await this.repo.save(account);
    await publishAll(this.events, account.pullEvents());
    return saved;
  }
}

export class PatchAccountUseCase {
  constructor(
    private readonly repo: IAccountRepository,
    private readonly events: IEventPublisher,
  ) {}

  /** Actualizacion parcial (PATCH): solo aplica los campos presentes. */
  async execute(id: string, patch: AccountPatch): Promise<Account> {
    const account = await loadOrFail(this.repo, id);
    account.apply(patch);
    const saved = await this.repo.save(account);
    await publishAll(this.events, account.pullEvents());
    return saved;
  }
}

export class DeleteAccountUseCase {
  constructor(
    private readonly repo: IAccountRepository,
    private readonly events: IEventPublisher,
  ) {}

  async execute(id: string): Promise<void> {
    const account = await loadOrFail(this.repo, id);
    account.delete();
    await this.repo.deleteById(account.id);
    await publishAll(this.events, account.pullEvents());
  }
}

export class SearchAccountsUseCase {
  constructor(private readonly repo: IAccountRepository) {}

  /** Busqueda con tope duro: nunca colecciones ilimitadas (API-O-005). */
  async execute(criteria: AccountSearchCriteria, limit = 20): Promise<Account[]> {
    const capped = Math.min(Math.max(limit, 1), MAX_LIMIT);
    return this.repo.search(criteria, capped);
  }
}

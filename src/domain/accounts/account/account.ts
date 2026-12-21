import { AggregateRoot } from '../../shared/aggregate-root.js';
import { ValidationException } from '../../shared/errors.js';
import { AccountDeleted, AccountOpened, AccountUpdated } from './account-events.js';
import { AccountId } from './account-id.js';
import { parseAccountStatus, type AccountStatus } from './account-status.js';
import { EmailAddress } from './email-address.js';
import { Money } from './money.js';

const MAX_HOLDER_NAME = 120;
const MAX_ACCOUNT_TYPE = 40;

/** Vista plana (primitivos) del agregado: persistencia, DTOs y logs. */
export interface AccountSnapshot {
  id: string;
  holderName: string;
  /** Dato sensible (PII): se enmascara en logs y respuestas. */
  email: string;
  accountType: string;
  balance: number;
  status: AccountStatus;
  createdAt: string; // ISO-8601
}

export interface OpenAccountProps {
  holderName: string;
  email: string;
  accountType: string;
  initialBalance: number;
}

/** Reemplazo total (PUT). Preserva id y createdAt. */
export interface AccountReplacement {
  holderName: string;
  email: string;
  accountType: string;
  balance: number;
  status: AccountStatus;
}

/** Actualizacion parcial (PATCH): solo se aplican los campos presentes. */
export type AccountPatch = Partial<AccountReplacement>;

function requiredText(value: string, field: string, max: number): string {
  if (value.trim().length === 0 || value.length > max) {
    throw new ValidationException(`Invalid ${field}`);
  }
  return value;
}

/**
 * Agregado raiz Account. Constructor privado: se crea con `open` (registra
 * AccountOpened) o se rehidrata con `restore` (sin eventos). Sin setters; los
 * cambios pasan por metodos de negocio que validan invariantes y registran eventos.
 */
export class Account extends AggregateRoot {
  private constructor(
    private readonly accountId: AccountId,
    private name: string,
    private mail: EmailAddress,
    private type: string,
    private funds: Money,
    private state: AccountStatus,
    private readonly created: string,
  ) {
    super();
  }

  static open(props: OpenAccountProps, now: Date = new Date()): Account {
    const account = new Account(
      AccountId.generate(),
      requiredText(props.holderName, 'holder name', MAX_HOLDER_NAME),
      EmailAddress.of(props.email),
      requiredText(props.accountType, 'account type', MAX_ACCOUNT_TYPE),
      Money.of(props.initialBalance),
      'ACTIVE',
      now.toISOString(),
    );
    account.record(new AccountOpened(account.accountId.value, now));
    return account;
  }

  static restore(snapshot: AccountSnapshot): Account {
    return new Account(
      AccountId.of(snapshot.id),
      requiredText(snapshot.holderName, 'holder name', MAX_HOLDER_NAME),
      EmailAddress.of(snapshot.email),
      requiredText(snapshot.accountType, 'account type', MAX_ACCOUNT_TYPE),
      Money.of(snapshot.balance),
      parseAccountStatus(snapshot.status),
      snapshot.createdAt,
    );
  }

  get id(): AccountId {
    return this.accountId;
  }
  get holderName(): string {
    return this.name;
  }
  get email(): EmailAddress {
    return this.mail;
  }
  get accountType(): string {
    return this.type;
  }
  get balance(): Money {
    return this.funds;
  }
  get status(): AccountStatus {
    return this.state;
  }
  get createdAt(): string {
    return this.created;
  }

  /** Reemplazo total. Registra AccountUpdated. */
  replace(replacement: AccountReplacement, now: Date = new Date()): void {
    this.assign(replacement);
    this.record(new AccountUpdated(this.accountId.value, now));
  }

  /** Cambio parcial. Registra AccountUpdated (tambien para cambios de estado). */
  apply(patch: AccountPatch, now: Date = new Date()): void {
    this.assign(patch);
    this.record(new AccountUpdated(this.accountId.value, now));
  }

  /** Marca la cuenta como eliminada. Registra AccountDeleted. */
  delete(now: Date = new Date()): void {
    this.record(new AccountDeleted(this.accountId.value, now));
  }

  toSnapshot(): AccountSnapshot {
    return {
      id: this.accountId.value,
      holderName: this.name,
      email: this.mail.value,
      accountType: this.type,
      balance: this.funds.amount,
      status: this.state,
      createdAt: this.created,
    };
  }

  /** Valida todo antes de mutar: o se aplica el cambio completo o ninguno. */
  private assign(change: AccountPatch): void {
    const name =
      change.holderName === undefined
        ? this.name
        : requiredText(change.holderName, 'holder name', MAX_HOLDER_NAME);
    const mail = change.email === undefined ? this.mail : EmailAddress.of(change.email);
    const type =
      change.accountType === undefined
        ? this.type
        : requiredText(change.accountType, 'account type', MAX_ACCOUNT_TYPE);
    const funds = change.balance === undefined ? this.funds : Money.of(change.balance);
    const state = change.status === undefined ? this.state : parseAccountStatus(change.status);
    this.name = name;
    this.mail = mail;
    this.type = type;
    this.funds = funds;
    this.state = state;
  }
}

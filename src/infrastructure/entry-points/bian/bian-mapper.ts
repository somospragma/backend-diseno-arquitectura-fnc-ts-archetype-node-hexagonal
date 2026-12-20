import type { AccountPatch, AccountSnapshot } from '@domain/accounts/account/account.js';
import type { AccountStatus } from '@domain/accounts/account/account-status.js';
import type { CreateAccountInput } from '@domain/accounts/usecases/account-usecases.js';
import { CurrencyCode } from '@domain/shared/currency-code.js';
import { BusinessException, ValidationException } from '@domain/shared/errors.js';
import { MonetaryAmount } from '@domain/shared/monetary-amount.js';
import { maskEmail } from '@infrastructure/helpers/masking.js';
import type { BianFacilityDto } from './bian.dto.js';

/**
 * [Perfil BIAN v14] Mapper DTO BIAN <-> comandos/vistas de dominio. El dominio no
 * almacena moneda: el perfil opera con UNA moneda por despliegue (`currency`), y
 * rechaza cualquier otra en la entrada.
 *
 * Carriers de campos que el schema oficial no modela de forma directa (ver
 * docs/bian.md): holderName -> CustomerReference.ItemInventoryType, email ->
 * AssociationReference.ContactPoint, saldo -> AccountBalance.AssetHolding.
 */
const STATUS_TO_BIAN: Readonly<Record<AccountStatus, string>> = {
  ACTIVE: 'Enabled',
  FROZEN: 'Disabled',
  CLOSED: 'Deleted',
};

const STATUS_FROM_BIAN: Readonly<Record<string, AccountStatus>> = {
  Enabled: 'ACTIVE',
  Disabled: 'FROZEN',
  Deleted: 'CLOSED',
};

function statusFromBian(bianStatus: string): AccountStatus {
  const status = STATUS_FROM_BIAN[bianStatus];
  if (!status) {
    throw new BusinessException('ACC-422-010', `Unsupported AccountStatus: ${bianStatus}`);
  }
  return status;
}

function requireCurrency(dto: BianFacilityDto, currency: CurrencyCode): void {
  if (dto.AccountCurrency !== undefined && dto.AccountCurrency !== currency.value) {
    throw new ValidationException('Unsupported AccountCurrency for this deployment');
  }
}

/** AccountBalance -> saldo numerico del dominio (DBIT con importe > 0 es invalido). */
function balanceFromBian(dto: BianFacilityDto, currency: CurrencyCode): number | undefined {
  const holding = dto.AccountBalance?.AssetHolding;
  if (holding === undefined) return undefined;
  const amount = MonetaryAmount.of(holding, currency);
  const signed =
    dto.AccountBalance?.CreditDebitIndicator === 'DBIT'
      ? MonetaryAmount.ofMinorUnits(-amount.minorUnits, currency)
      : amount;
  return Number(signed.toDecimalString());
}

function required<T>(value: T | undefined, name: string): T {
  if (value === undefined) {
    throw new ValidationException(`Missing required property ${name}`);
  }
  return value;
}

/** Initiate -> comando de creacion. */
export function toCreateInput(dto: BianFacilityDto, currency: CurrencyCode): CreateAccountInput {
  const holderName = required(dto.CustomerReference?.ItemInventoryType, 'CustomerReference');
  const email = required(dto.AssociationReference?.ContactPoint, 'AssociationReference');
  const accountType = required(
    dto.AccountType?.Currentaccounttypevalues,
    'AccountType.Currentaccounttypevalues',
  );
  required(dto.AccountCurrency, 'AccountCurrency');
  requireCurrency(dto, currency);
  return {
    holderName,
    email,
    accountType,
    initialBalance: balanceFromBian(dto, currency) ?? 0,
  };
}

/** Update -> parche (solo los campos presentes). */
export function toUpdatePatch(dto: BianFacilityDto, currency: CurrencyCode): AccountPatch {
  requireCurrency(dto, currency);
  const patch: AccountPatch = {};
  const holderName = dto.CustomerReference?.ItemInventoryType;
  const email = dto.AssociationReference?.ContactPoint;
  const accountType = dto.AccountType?.Currentaccounttypevalues;
  const status = dto.AccountStatus?.Accountstatustypevalues;
  const balance = balanceFromBian(dto, currency);
  if (holderName !== undefined) patch.holderName = holderName;
  if (email !== undefined) patch.email = email;
  if (accountType !== undefined) patch.accountType = accountType;
  if (status !== undefined) patch.status = statusFromBian(status);
  if (balance !== undefined) patch.balance = balance;
  return patch;
}

/** Control -> parche de estado (AccountStatus obligatorio). */
export function toControlPatch(dto: BianFacilityDto): AccountPatch {
  const status = required(dto.AccountStatus?.Accountstatustypevalues, 'AccountStatus');
  return { status: statusFromBian(status) };
}

/** Cuerpo de respuesta BIAN (mismos nombres de propiedad que el schema oficial). */
export interface BianFacilityView {
  CurrentAccountNumber: { Account: string };
  CustomerReference: { ItemInventoryType: string };
  AccountType: { Currentaccounttypevalues: string };
  AccountCurrency: string;
  AssociationReference: { ContactPoint: string };
  AccountBalance: { Type: string; CreditDebitIndicator: string; AssetHolding: string };
  AccountStatus: { Accountstatustypevalues: string };
}

/** Vista de dominio -> cuerpo BIAN (respuesta). El email se enmascara (PII). */
export function toFacility(snapshot: AccountSnapshot, currency: CurrencyCode): BianFacilityView {
  return {
    CurrentAccountNumber: { Account: snapshot.id },
    CustomerReference: { ItemInventoryType: snapshot.holderName },
    AccountType: { Currentaccounttypevalues: snapshot.accountType },
    AccountCurrency: currency.value,
    AssociationReference: { ContactPoint: maskEmail(snapshot.email) },
    AccountBalance: {
      Type: 'CLBD',
      CreditDebitIndicator: 'CRDT',
      AssetHolding: snapshot.balance.toFixed(currency.minorUnits),
    },
    AccountStatus: { Accountstatustypevalues: STATUS_TO_BIAN[snapshot.status] },
  };
}

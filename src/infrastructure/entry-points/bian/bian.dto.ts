import { z } from 'zod';

/**
 * [Perfil BIAN v14] DTOs: subconjunto minimo de las propiedades de los schemas
 * oficiales InitiateCurrentAccountFacility / UpdateCurrentAccountFacility /
 * ControlCurrentAccountFacility / RetrieveCurrentAccountFacility (las cuatro
 * comparten propiedades). Nombres EXACTOS del YAML; ver bian-contract.test.ts.
 */
const BIAN_ACCOUNT_TYPES = [
  'BusinessCurrentAccount',
  'PersonalCurrentAccount',
  'StandardCurrentAccount',
  'StudentCurrentAccount',
  'YouthCurrentAccount',
  'JointCurrentAccount',
  'SalaryAccount',
  'IslamicCurrentAccount',
  'BasicBankAccount',
  'PrivateBankingCurrentAccount',
] as const;

const BIAN_ACCOUNT_STATUSES = [
  'Enabled',
  'Disabled',
  'Deleted',
  'Proforma',
  'Pending',
] as const;

/**
 * Propiedades usadas por propiedad de primer nivel. `'string'` indica que el
 * schema oficial referenciado es un string simple (sin propiedades anidadas).
 */
export const BIAN_DTO_PROPERTIES: Readonly<Record<string, readonly string[] | 'string'>> = {
  CurrentAccountNumber: ['Account', 'IBAN'],
  CustomerReference: ['ItemInventoryType'],
  AccountType: ['Currentaccounttypevalues'],
  AccountCurrency: 'string',
  AssociationReference: ['ContactPoint'],
  AccountBalance: ['Type', 'CreditDebitIndicator', 'AssetHolding'],
  AccountStatus: ['Accountstatustypevalues'],
};

/** Schemas oficiales del CR contra los que se verifican las propiedades. */
export const BIAN_CR_SCHEMAS = [
  'InitiateCurrentAccountFacility',
  'UpdateCurrentAccountFacility',
  'ControlCurrentAccountFacility',
  'RetrieveCurrentAccountFacility',
] as const;

const DECIMAL = /^\d+(\.\d+)?$/;

const currentAccountNumber = z.strictObject({
  Account: z.string().min(1).max(128).optional(),
  IBAN: z.string().max(34).optional(),
});
const customerReference = z.strictObject({
  ItemInventoryType: z.string().min(1).max(120).optional(),
});
const accountType = z.strictObject({
  Currentaccounttypevalues: z.enum(BIAN_ACCOUNT_TYPES).optional(),
});
const associationReference = z.strictObject({
  ContactPoint: z.email().max(254).optional(),
});
const accountBalance = z.strictObject({
  Type: z.string().max(20).optional(),
  CreditDebitIndicator: z.enum(['CRDT', 'DBIT']).optional(),
  AssetHolding: z.string().max(40).regex(DECIMAL).optional(),
});
const accountStatus = z.strictObject({
  Accountstatustypevalues: z.enum(BIAN_ACCOUNT_STATUSES).optional(),
});

export const bianFacilitySchema = z.strictObject({
  CurrentAccountNumber: currentAccountNumber.optional(),
  CustomerReference: customerReference.optional(),
  AccountType: accountType.optional(),
  AccountCurrency: z.string().length(3).optional(),
  AssociationReference: associationReference.optional(),
  AccountBalance: accountBalance.optional(),
  AccountStatus: accountStatus.optional(),
});

export type BianFacilityDto = z.infer<typeof bianFacilitySchema>;

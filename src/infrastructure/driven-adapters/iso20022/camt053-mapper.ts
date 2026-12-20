import { XMLParser, XMLValidator } from 'fast-xml-parser';
import { BalanceStatement } from '@domain/accounts/balance-statement.js';
import { CurrencyCode } from '@domain/shared/currency-code.js';
import { ValidationException } from '@domain/shared/errors.js';
import { Iban } from '@domain/shared/iban.js';
import { MonetaryAmount } from '@domain/shared/monetary-amount.js';
import {
  camt053Namespace,
  DEFAULT_CAMT053_VERSION,
  type Camt053Version,
} from './camt053-version.js';

/**
 * [Perfil ISO 20022] Capa anticorrupcion para camt.053.001.13 (por defecto) o .08
 * (BankToCustomerStatement) saliente: saldo de una cuenta como estado de cuenta. Un solo
 * mapper parametrizado por version (solo cambia el namespace). Etapa 1: subconjunto minimo
 * (ver docs/profiles.md; etapa 2 = clases generadas desde el XSD). NUNCA lo importa el dominio.
 */

export interface Camt053Meta {
  /** GrpHdr/MsgId (Max35Text). */
  messageId: string;
  /** GrpHdr/CreDtTm. */
  createdAt: Date;
  /** Stmt/Id (Max35Text). */
  statementId: string;
}

const MAX35 = 35;

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function requireMax35(value: string, field: string): string {
  if (value.length < 1 || value.length > MAX35) {
    throw new ValidationException(`Invalid ${field}`);
  }
  return value;
}

/** Dominio -> XML camt.053.001.<version> (por defecto 13). */
export function toCamt053Xml(
  statement: BalanceStatement,
  meta: Camt053Meta,
  version: Camt053Version = DEFAULT_CAMT053_VERSION,
): string {
  const messageId = escapeXml(requireMax35(meta.messageId, 'MsgId'));
  const statementId = escapeXml(requireMax35(meta.statementId, 'Stmt/Id'));
  const { balance } = statement;
  const indicator = balance.isNegative() ? 'DBIT' : 'CRDT';
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    `<Document xmlns="${camt053Namespace(version)}">`,
    '<BkToCstmrStmt>',
    `<GrpHdr><MsgId>${messageId}</MsgId><CreDtTm>${meta.createdAt.toISOString()}</CreDtTm></GrpHdr>`,
    '<Stmt>',
    `<Id>${statementId}</Id>`,
    `<Acct><Id><IBAN>${escapeXml(statement.account.value)}</IBAN></Id></Acct>`,
    '<Bal>',
    '<Tp><CdOrPrtry><Cd>CLBD</Cd></CdOrPrtry></Tp>',
    `<Amt Ccy="${escapeXml(balance.currency.value)}">${balance.abs().toDecimalString()}</Amt>`,
    `<CdtDbtInd>${indicator}</CdtDbtInd>`,
    `<Dt><Dt>${statement.date}</Dt></Dt>`,
    '</Bal>',
    '</Stmt>',
    '</BkToCstmrStmt>',
    '</Document>',
  ].join('');
}

type XmlNode = Record<string, unknown>;

function child(node: unknown, key: string): unknown {
  const value = typeof node === 'object' && node !== null ? (node as XmlNode)[key] : undefined;
  if (value === undefined) {
    throw new ValidationException(`camt.053: missing element ${key}`);
  }
  return value;
}

function text(node: unknown, key: string): string {
  const value = child(node, key);
  if (typeof value !== 'string') {
    throw new ValidationException(`camt.053: element ${key} must be text`);
  }
  return value;
}

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  parseTagValue: false,
  parseAttributeValue: false,
  isArray: (name) => name === 'Bal',
});

function isClosingBalance(bal: unknown): boolean {
  return text(child(child(bal, 'Tp'), 'CdOrPrtry'), 'Cd') === 'CLBD';
}

/**
 * XML camt.053.001.<version> -> dominio (saldo CLBD de la primera cuenta). Estricto: rechaza
 * un namespace distinto al de la version indicada (por defecto 13).
 */
export function fromCamt053Xml(
  xml: string,
  version: Camt053Version = DEFAULT_CAMT053_VERSION,
): BalanceStatement {
  if (XMLValidator.validate(xml) !== true) {
    throw new ValidationException('camt.053: malformed XML');
  }
  const root = child(parser.parse(xml), 'Document');
  if (text(root, '@_xmlns') !== camt053Namespace(version)) {
    throw new ValidationException('camt.053: unexpected namespace');
  }
  const stmt = child(child(root, 'BkToCstmrStmt'), 'Stmt');
  const iban = Iban.of(text(child(child(stmt, 'Acct'), 'Id'), 'IBAN'));
  const balances = child(stmt, 'Bal') as unknown[];
  const closing = balances.find(isClosingBalance);
  if (closing === undefined) {
    throw new ValidationException('camt.053: no CLBD balance');
  }
  const amt = child(closing, 'Amt');
  const magnitude = MonetaryAmount.of(text(amt, '#text'), CurrencyCode.of(text(amt, '@_Ccy')));
  const indicator = text(closing, 'CdtDbtInd');
  if (indicator !== 'CRDT' && indicator !== 'DBIT') {
    throw new ValidationException('camt.053: invalid CdtDbtInd');
  }
  const balance =
    indicator === 'DBIT'
      ? MonetaryAmount.ofMinorUnits(-magnitude.minorUnits, magnitude.currency)
      : magnitude;
  return BalanceStatement.of(iban, balance, text(child(closing, 'Dt'), 'Dt'));
}

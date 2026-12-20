import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import * as fc from 'fast-check';
import { BalanceStatement } from '@domain/accounts/balance-statement.js';
import { CurrencyCode } from '@domain/shared/currency-code.js';
import { TechnicalException, ValidationException } from '@domain/shared/errors.js';
import { Iban } from '@domain/shared/iban.js';
import { MonetaryAmount } from '@domain/shared/monetary-amount.js';
import { balanceStatementArb } from '../../../test-support/arbitraries.js';
import { validateAgainstXsd, xsdAvailable, xsdPath } from '../../../test-support/xsd-validator.js';
import { Iso20022BalanceStatementGateway } from './balance-statement-gateway.js';
import { fromCamt053Xml, toCamt053Xml, type Camt053Meta } from './camt053-mapper.js';
import {
  CAMT053_VERSION_ENV,
  CAMT053_VERSIONS,
  DEFAULT_CAMT053_VERSION,
  camt053Namespace,
  loadCamt053Version,
  type Camt053Version,
} from './camt053-version.js';

const META: Camt053Meta = {
  messageId: 'MSG0001',
  createdAt: new Date('2026-01-31T10:20:30.000Z'),
  statementId: 'STMT0001',
};
const iban = Iban.of('GB82WEST12345698765432');
const usd = CurrencyCode.of('USD');
const statement = (amount: string, date = '2026-01-31'): BalanceStatement =>
  BalanceStatement.of(iban, MonetaryAmount.of(amount, usd), date);
const versionArb: fc.Arbitrary<Camt053Version> = fc.constantFrom(...CAMT053_VERSIONS);
const NS13 = camt053Namespace('13');
const NS08 = camt053Namespace('08');

describe('configuracion de version (falla al arranque)', () => {
  it('la version por defecto es 13 y los namespaces son los oficiales', () => {
    expect(DEFAULT_CAMT053_VERSION).toBe('13');
    expect(NS13).toBe('urn:iso:std:iso:20022:tech:xsd:camt.053.001.13');
    expect(NS08).toBe('urn:iso:std:iso:20022:tech:xsd:camt.053.001.08');
  });
  it('ausente => 13; 13 y 08 son validos', () => {
    expect(loadCamt053Version({})).toBe('13');
    expect(loadCamt053Version({ [CAMT053_VERSION_ENV]: '13' })).toBe('13');
    expect(loadCamt053Version({ [CAMT053_VERSION_ENV]: '08' })).toBe('08');
  });
  it.each(['', '8', 'v13', '14', '09', ' 13', '13 '])('rechaza la version %p', (value) => {
    expect(() => loadCamt053Version({ [CAMT053_VERSION_ENV]: value })).toThrow(
      `Invalid ${CAMT053_VERSION_ENV}`,
    );
  });
  it('lee process.env por defecto', () => {
    const previous = process.env[CAMT053_VERSION_ENV];
    try {
      process.env[CAMT053_VERSION_ENV] = '08';
      expect(loadCamt053Version()).toBe('08');
    } finally {
      if (previous === undefined) delete process.env[CAMT053_VERSION_ENV];
      else process.env[CAMT053_VERSION_ENV] = previous;
    }
  });
});

describe.each(CAMT053_VERSIONS)('camt.053.001.%s (ejemplos)', (version) => {
  const ns = camt053Namespace(version);
  const toXml = (s: BalanceStatement, meta: Camt053Meta = META): string =>
    toCamt053Xml(s, meta, version);
  const fromXml = (xml: string): BalanceStatement => fromCamt053Xml(xml, version);
  it('serializa los campos minimos con el namespace oficial de la version', () => {
    const xml = toXml(statement('10.50'));
    expect(xml).toContain(`<Document xmlns="${ns}">`);
    expect(xml).toContain('<GrpHdr><MsgId>MSG0001</MsgId><CreDtTm>2026-01-31T10:20:30.000Z');
    expect(xml).toContain('<Stmt><Id>STMT0001</Id>');
    expect(xml).toContain('<Acct><Id><IBAN>GB82WEST12345698765432</IBAN></Id></Acct>');
    expect(xml).toContain('<Cd>CLBD</Cd>');
    expect(xml).toContain('<Amt Ccy="USD">10.50</Amt>');
    expect(xml).toContain('<CdtDbtInd>CRDT</CdtDbtInd>');
    expect(xml).toContain('<Dt><Dt>2026-01-31</Dt></Dt>');
  });
  it('un saldo negativo se emite como DBIT con importe absoluto', () => {
    const xml = toXml(statement('-3.20'));
    expect(xml).toContain('<Amt Ccy="USD">3.20</Amt>');
    expect(xml).toContain('<CdtDbtInd>DBIT</CdtDbtInd>');
    expect(fromXml(xml).balance.toDecimalString()).toBe('-3.20');
  });
  it('lee un XML camt.053 con varios saldos y toma el CLBD', () => {
    const xml =
      `<Document xmlns="${ns}"><BkToCstmrStmt><Stmt><Id>S</Id>` +
      '<Acct><Id><IBAN>GB82WEST12345698765432</IBAN></Id></Acct>' +
      '<Bal><Tp><CdOrPrtry><Cd>OPBD</Cd></CdOrPrtry></Tp><Amt Ccy="USD">1.00</Amt>' +
      '<CdtDbtInd>CRDT</CdtDbtInd><Dt><Dt>2026-01-30</Dt></Dt></Bal>' +
      '<Bal><Tp><CdOrPrtry><Cd>CLBD</Cd></CdOrPrtry></Tp><Amt Ccy="EUR">7.25</Amt>' +
      '<CdtDbtInd>CRDT</CdtDbtInd><Dt><Dt>2026-01-31</Dt></Dt></Bal>' +
      '</Stmt></BkToCstmrStmt></Document>';
    const parsed = fromXml(xml);
    expect(parsed.balance.toDecimalString()).toBe('7.25');
    expect(parsed.balance.currency.value).toBe('EUR');
    expect(parsed.date).toBe('2026-01-31');
  });
  it('rechaza ids Max35Text invalidos al serializar', () => {
    expect(() => toXml(statement('1'), { ...META, messageId: '' })).toThrow(ValidationException);
    expect(() => toXml(statement('1'), { ...META, statementId: 'x'.repeat(36) })).toThrow(
      ValidationException,
    );
  });
  it('escapa caracteres especiales en los ids', () => {
    const xml = toXml(statement('1'), { ...META, messageId: `a&b<c>"d'` });
    expect(xml).toContain('<MsgId>a&amp;b&lt;c&gt;&quot;d&apos;</MsgId>');
  });
  const valid = toCamt053Xml(statement('1.00'), META, version);
  const otherNs = version === '13' ? NS08 : NS13;
  it.each([
    ['XML mal formado', '<Document'],
    ['namespace de otra version', valid.replace(ns, otherNs)],
    ['namespace inesperado', valid.replace(ns, 'urn:other')],
    ['sin Document', '<Other/>'],
    ['sin saldo CLBD', valid.replace('<Cd>CLBD</Cd>', '<Cd>OPBD</Cd>')],
    ['indicador invalido', valid.replace('CRDT', 'XXXX')],
    ['moneda invalida', valid.replace('Ccy="USD"', 'Ccy="ZZZ"')],
    ['IBAN invalido', valid.replace('GB82WEST12345698765432', 'GB00WEST12345698765432')],
    ['fecha invalida', valid.replace('<Dt><Dt>2026-01-31', '<Dt><Dt>2026-02-31')],
    ['elemento no textual', valid.replace('GB82WEST12345698765432</IBAN>', '<x/></IBAN>')],
  ])('rechaza %s', (_name, xml) => {
    expect(() => fromXml(xml)).toThrow(ValidationException);
  });
});

describe('camt.053 (propiedades)', () => {
  it('PBT round-trip: fromXml(toXml(x)) == x en ambas versiones', () => {
    fc.assert(
      fc.property(balanceStatementArb, versionArb, (generated, version) => {
        const parsed = fromCamt053Xml(toCamt053Xml(generated, META, version), version);
        expect(parsed.equals(generated)).toBe(true);
      }),
    );
  });
  it('PBT: un documento no se lee con el namespace de la otra version', () => {
    fc.assert(
      fc.property(balanceStatementArb, versionArb, (generated, version) => {
        const other: Camt053Version = version === '13' ? '08' : '13';
        const xml = toCamt053Xml(generated, META, version);
        expect(() => fromCamt053Xml(xml, other)).toThrow(ValidationException);
      }),
    );
  });
  it('PBT: ids Max35Text validos se conservan y el XML sigue siendo legible', () => {
    const idArb = fc
      .array(fc.constantFrom(...'ABCDEF0123456789-'.split('')), { minLength: 1, maxLength: 35 })
      .map((chars) => chars.join(''));
    fc.assert(
      fc.property(balanceStatementArb, idArb, idArb, (generated, messageId, statementId) => {
        const xml = toCamt053Xml(generated, { ...META, messageId, statementId });
        expect(xml).toContain(`<MsgId>${messageId}</MsgId>`);
        expect(fromCamt053Xml(xml).equals(generated)).toBe(true);
      }),
    );
  });
});

const xsdReady = CAMT053_VERSIONS.every(xsdAvailable);
const xsdIt = xsdReady ? it : it.skip;
const XSD_SKIP_TITLE = 'XSD oficial no presente: ver docs/profiles.md';
const XSD_TIMEOUT_MS = 120_000;

describe.each(CAMT053_VERSIONS)('XSD oficial v%s (xmllint-wasm)', (version) => {
  const title = (text: string): string => (xsdReady ? text : XSD_SKIP_TITLE);
  const good = toCamt053Xml(statement('10.50'), META, version);
  xsdIt(
    title('el XML generado valida contra el XSD'),
    async () => {
      expect(await validateAgainstXsd(good, version)).toEqual([]);
      const negative = toCamt053Xml(statement('-3.20'), META, version);
      expect(await validateAgainstXsd(negative, version)).toEqual([]);
    },
    XSD_TIMEOUT_MS,
  );
  xsdIt(
    title('rechaza XML invalido: falta MsgId, moneda invalida, namespace de otra version'),
    async () => {
      const otherVersion: Camt053Version = version === '13' ? '08' : '13';
      const invalid = [
        good.replace('<MsgId>MSG0001</MsgId>', ''),
        good.replace('Ccy="USD"', 'Ccy="usd"'),
        good.replace('Ccy="USD"', 'Ccy="USDX"'),
        good.replace('<CdtDbtInd>CRDT</CdtDbtInd>', '<CdtDbtInd>XXXX</CdtDbtInd>'),
        good.replace(camt053Namespace(version), camt053Namespace(otherVersion)),
      ];
      for (const xml of invalid) {
        expect((await validateAgainstXsd(xml, version)).length).toBeGreaterThan(0);
      }
    },
    XSD_TIMEOUT_MS,
  );
  xsdIt(
    title('PBT: todo XML generado valida contra el XSD'),
    async () => {
      await fc.assert(
        fc.asyncProperty(balanceStatementArb, async (generated) => {
          const xml = toCamt053Xml(generated, META, version);
          expect(await validateAgainstXsd(xml, version)).toEqual([]);
        }),
        { numRuns: 25 },
      );
    },
    XSD_TIMEOUT_MS,
  );
});

describe('XSD oficiales versionados (checksum)', () => {
  const source = readFileSync(resolve(process.cwd(), 'contracts/iso20022/SOURCE'), 'utf8');
  const declared = new Map<string, string>();
  for (const m of source.matchAll(/local:\s*(\S+)\s+sha256:\s*([0-9a-f]{64})/g)) {
    declared.set(m[1] as string, m[2] as string);
  }
  it.each(CAMT053_VERSIONS)('el sha256 de camt.053.001.%s coincide con SOURCE', (version) => {
    const file = `camt.053.001.${version}.xsd`;
    const bytes = readFileSync(xsdPath(version));
    expect(declared.get(file)).toBe(createHash('sha256').update(bytes).digest('hex'));
    expect(bytes.toString('utf8')).toContain(`targetNamespace="${camt053Namespace(version)}"`);
  });
});

describe('Iso20022BalanceStatementGateway', () => {
  it('serializa el estado y lo entrega al sink con ids generados', async () => {
    const sink = jest.fn(async () => undefined);
    let n = 0;
    const gateway = new Iso20022BalanceStatementGateway(
      sink,
      () => META.createdAt,
      () => `ID${++n}`,
    );
    await gateway.emit(statement('5.00'));
    expect(sink).toHaveBeenCalledTimes(1);
    const [message] = sink.mock.calls[0] as unknown as [{ messageId: string; xml: string }];
    expect(message.messageId).toBe('ID1');
    expect(message.xml).toContain('<MsgId>ID1</MsgId>');
    expect(message.xml).toContain('<Id>ID2</Id>');
  });

  it('usa reloj e ids por defecto (ids <= 35 caracteres)', async () => {
    const sink = jest.fn(async () => undefined);
    await new Iso20022BalanceStatementGateway(sink).emit(statement('5.00'));
    const [message] = sink.mock.calls[0] as unknown as [{ messageId: string }];
    expect(message.messageId).toHaveLength(32);
  });

  it('emite en la version inyectada (08) y por defecto en la 13', async () => {
    const sink = jest.fn(async () => undefined);
    await new Iso20022BalanceStatementGateway(sink, undefined, undefined, '08').emit(
      statement('5.00'),
    );
    await new Iso20022BalanceStatementGateway(sink, undefined, undefined, '13').emit(
      statement('5.00'),
    );
    const xmls = sink.mock.calls.map((c) => (c as unknown as [{ xml: string }])[0].xml);
    expect(xmls[0]).toContain(`xmlns="${NS08}"`);
    expect(xmls[1]).toContain(`xmlns="${NS13}"`);
  });
  it('falla al construirse con ISO20022_CAMT053_VERSION invalida (fail-fast)', () => {
    const previous = process.env[CAMT053_VERSION_ENV];
    try {
      process.env[CAMT053_VERSION_ENV] = '99';
      expect(() => new Iso20022BalanceStatementGateway(async () => undefined)).toThrow(
        `Invalid ${CAMT053_VERSION_ENV}`,
      );
    } finally {
      if (previous === undefined) delete process.env[CAMT053_VERSION_ENV];
      else process.env[CAMT053_VERSION_ENV] = previous;
    }
  });
  it('traduce el fallo del sink a TechnicalException', async () => {
    const gateway = new Iso20022BalanceStatementGateway(async () => {
      throw new Error('sink down');
    });
    await expect(gateway.emit(statement('5.00'))).rejects.toBeInstanceOf(TechnicalException);
  });
});

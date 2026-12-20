/**
 * [Perfil BIAN v14] Test de contrato (FIN-O-002/003/005). Parte del perfil: se borra
 * junto con `bian/` y `contracts/bian/`.
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parse } from 'yaml';
import { BIAN_CR_SCHEMAS, BIAN_DTO_PROPERTIES, bianFacilitySchema } from './bian.dto.js';
import { BIAN_EVENT_CHANNELS } from './bian-events.js';
import { BIAN_MOUNT_PREFIX, BIAN_ROUTES } from './bian-routes.js';

const CONTRACTS = resolve(process.cwd(), 'contracts/bian');
const read = (relative: string): string => readFileSync(resolve(CONTRACTS, relative), 'utf8');
const loadYaml = (relative: string): any => parse(read(relative), { uniqueKeys: false });

const sha256 = (relative: string): string =>
  createHash('sha256')
    .update(readFileSync(resolve(CONTRACTS, relative)))
    .digest('hex');

const openapi = loadYaml('CurrentAccount.yaml');
const asyncapi = loadYaml('asyncapi/CurrentAccount.yaml');
const METHODS = ['get', 'put', 'post', 'delete', 'patch'];

function deref(schema: any): any {
  let current = schema;
  while (current && current.$ref) {
    const name = String(current.$ref).replace('#/components/schemas/', '');
    current = openapi.components.schemas[name];
  }
  return current;
}

describe('contrato BIAN: checksum de la fuente fijada (FIN-O-002)', () => {
  const source = loadYaml('SOURCE');

  it('SOURCE referencia el commit y las dos especificaciones', () => {
    expect(source.commit).toBe('d8f05a0ed600c6574f3d3bcaba031997900c03d8');
    expect(source.files.map((f: any) => f.local).sort()).toEqual([
      'CurrentAccount.yaml',
      'asyncapi/CurrentAccount.yaml',
    ]);
  });

  it('el sha256 de cada archivo coincide con SOURCE', () => {
    for (const file of source.files) {
      expect(sha256(file.local)).toBe(file.sha256);
    }
  });
});

describe('contrato BIAN: rutas del CR (FIN-O-003)', () => {
  const official: { method: string; path: string; operationId: string }[] = [];
  for (const [path, item] of Object.entries<any>(openapi.paths)) {
    for (const method of METHODS) {
      const operationId: string | undefined = item[method]?.operationId;
      if (operationId?.startsWith('CurrentAccountFacility/')) {
        official.push({ method: method.toUpperCase(), path, operationId });
      }
    }
  }

  it('cada ruta expuesta existe en el YAML oficial con metodo y operationId', () => {
    for (const route of BIAN_ROUTES) {
      const op = openapi.paths[route.path]?.[route.method.toLowerCase()];
      expect(op?.operationId).toBe(route.operationId);
    }
  });

  it('las rutas se montan bajo /bian/v14 (prefijo no oficial, excluido de la comparacion)', () => {
    expect(BIAN_MOUNT_PREFIX).toBe('/bian/v14');
    for (const route of BIAN_ROUTES) {
      expect(route.path.startsWith(BIAN_MOUNT_PREFIX)).toBe(false);
    }
  });

  it('no hay rutas extra: se exponen exactamente las operaciones del CR', () => {
    const exposed = BIAN_ROUTES.map((r) => `${r.method} ${r.path} ${r.operationId}`).sort();
    const expected = official.map((o) => `${o.method} ${o.path} ${o.operationId}`).sort();
    expect(exposed).toEqual(expected);
    expect(exposed).toHaveLength(4);
  });
});

describe('contrato BIAN: propiedades de los DTOs (FIN-O-003)', () => {
  it.each([...BIAN_CR_SCHEMAS])('cada propiedad del DTO existe en %s', (schemaName) => {
    const schema = openapi.components.schemas[schemaName];
    expect(schema).toBeDefined();
    for (const [property, nested] of Object.entries(BIAN_DTO_PROPERTIES)) {
      const definition = schema.properties[property];
      expect(definition).toBeDefined();
      const target = deref(definition);
      if (nested === 'string') {
        expect(target.type).toBe('string');
      } else {
        for (const child of nested) {
          expect(Object.keys(target.properties)).toContain(child);
        }
      }
    }
  });

  it('el schema zod expone exactamente las propiedades de primer nivel declaradas', () => {
    expect(Object.keys(bianFacilitySchema.shape).sort()).toEqual(
      Object.keys(BIAN_DTO_PROPERTIES).sort(),
    );
  });

  it('los enums del DTO son subconjunto de los enums oficiales', () => {
    const types = openapi.components.schemas.Currentaccounttypevalues.properties;
    const statuses = openapi.components.schemas.Accountstatustypevalues.properties;
    const accountType = bianFacilitySchema.shape.AccountType.unwrap().shape;
    const status = bianFacilitySchema.shape.AccountStatus.unwrap().shape;
    for (const value of accountType.Currentaccounttypevalues.unwrap().options) {
      expect(types.Currentaccounttypevalues.enum.map((v: string) => v.trim())).toContain(value);
    }
    for (const value of status.Accountstatustypevalues.unwrap().options) {
      expect(statuses.Accountstatustypevalues.enum.map((v: string) => v.trim())).toContain(value);
    }
  });
});

describe('contrato BIAN: canales de eventos (FIN-O-005)', () => {
  it('los canales usados al mapear eventos existen en el AsyncAPI', () => {
    const channels = Object.keys(asyncapi.channels);
    for (const channel of Object.values(BIAN_EVENT_CHANNELS)) {
      expect(channels).toContain(channel);
      expect(asyncapi.channels[channel].address).toBe(channel);
    }
  });
});

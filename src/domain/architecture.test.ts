import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import {
  aggregateRoots,
  aggregateRootViolations,
  contextViolations,
  innerEntities,
  innerEntityViolations,
  repositoryViolations,
  valueObjects,
  valueObjectViolations,
  type SourceFile,
} from '../test-support/architecture-rules.js';

const DOMAIN_ROOT = resolve(process.cwd(), 'src/domain');

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    return statSync(full).isDirectory() ? walk(full) : [full];
  });
}

function domainSources(): SourceFile[] {
  return walk(DOMAIN_ROOT)
    .filter((p) => p.endsWith('.ts') && !p.endsWith('.test.ts'))
    .map((path) => ({ path, text: readFileSync(path, 'utf8') }));
}

const file = (path: string, text: string): SourceFile => ({
  path: resolve(DOMAIN_ROOT, path),
  text,
});

describe('arquitectura DDD sobre el dominio real', () => {
  const files = domainSources();

  it('detecta las clases esperadas (la regla no es vacua)', () => {
    expect(aggregateRoots(files).map((c) => c.name)).toEqual(['Account']);
    const vos = valueObjects(files).map((c) => c.name);
    expect(vos).toEqual(
      expect.arrayContaining([
        'AccountId',
        'EmailAddress',
        'Money',
        'CurrencyCode',
        'MonetaryAmount',
        'Iban',
        'Bic',
        'BalanceStatement',
      ]),
    );
    expect(innerEntities(files)).toHaveLength(0);
  });

  it('regla 2: value objects inmutables', () => {
    expect(valueObjectViolations(files)).toEqual([]);
  });

  it('regla 3: raices sin setters ni referencias a otras raices', () => {
    expect(aggregateRootViolations(files)).toEqual([]);
  });

  it('regla 4: repositorios solo con raices, ids/VO o criterios', () => {
    expect(repositoryViolations(files)).toEqual([]);
  });

  it('regla 5: contextos independientes', () => {
    expect(contextViolations(files, DOMAIN_ROOT)).toEqual([]);
  });

  it('regla 6: entidades internas no accesibles fuera de su agregado', () => {
    expect(innerEntityViolations(files)).toEqual([]);
  });
});

describe('las reglas detectan violaciones (muestras sinteticas)', () => {
  it('regla 2: VO mutable', () => {
    const bad = file(
      'accounts/account/bad-vo.ts',
      `export class BadVo implements ValueObject {
         constructor(public value: string) {}
         set value2(v: string) {}
       }`,
    );
    const out = valueObjectViolations([bad]);
    expect(out).toEqual(
      expect.arrayContaining([
        'BadVo: falta Object.freeze(this)',
        'BadVo: tiene setter',
        'BadVo: parametro de constructor no readonly (public value: string)',
      ]),
    );
  });

  it('regla 3: raiz con setter y referencia a otra raiz', () => {
    const a = file(
      'accounts/account/a.ts',
      `export class A extends AggregateRoot {
         private owner: B;
         set name(v: string) {}
       }`,
    );
    const b = file('accounts/account/b.ts', 'export class B extends AggregateRoot {}');
    const out = aggregateRootViolations([a, b]);
    expect(out).toEqual(
      expect.arrayContaining(['A: tiene setter', 'A: referencia a otra raiz (B); usar su ID']),
    );
  });

  it('regla 4: repositorio que expone una entidad interna', () => {
    const root = file('accounts/account/a.ts', 'export class A extends AggregateRoot {}');
    const entity = file('accounts/account/line.ts', 'export class Line extends Entity<Id> {}');
    const port = file(
      'accounts/ports/a-repository.ts',
      `import type { A } from '../account/a.js';
       import type { Line } from '../account/line.js';
       import type { ACriteria } from '../criteria.js';
       export interface IARepository { find(): Promise<Line>; save(a: A): Promise<A>; }`,
    );
    expect(repositoryViolations([root, entity, port])).toEqual([
      `${port.path}: tipo no permitido en el repositorio (Line)`,
    ]);
  });

  it('regla 5: un contexto que importa a otro', () => {
    const f = file('accounts/usecases/x.ts', `import { Y } from '../../billing/y.js';`);
    const out = contextViolations([f], DOMAIN_ROOT);
    expect(out).toEqual([`${f.path}: el contexto accounts depende del contexto billing`]);
  });

  it('regla 5: shared y el mismo contexto son importables', () => {
    const f = file(
      'accounts/usecases/x.ts',
      [
        `import { Y } from '../account/y.js';`,
        `import { Z } from '../../shared/z.js';`,
        `import { W } from 'zod';`,
      ].join('\n'),
    );
    expect(contextViolations([f], DOMAIN_ROOT)).toEqual([]);
  });

  it('regla 6: entidad interna usada fuera del agregado', () => {
    const entity = file('accounts/account/line.ts', 'export class Line extends Entity<Id> {}');
    const outsider = file('accounts/usecases/u.ts', `import { Line } from '../account/line.js';`);
    const sibling = file('accounts/account/a.ts', `import { Line } from './line.js';`);
    expect(innerEntityViolations([entity, outsider, sibling])).toEqual([
      `${outsider.path}: usa la entidad interna Line fuera de su agregado`,
    ]);
  });
});

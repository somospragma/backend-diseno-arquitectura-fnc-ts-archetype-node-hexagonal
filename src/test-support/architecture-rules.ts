/**
 * Reglas de arquitectura DDD (ARQ-O-017) como funciones puras sobre codigo fuente.
 * Las usa `architecture.test.ts` (sobre el dominio real y sobre muestras sinteticas
 * que prueban que cada regla SI detecta violaciones). Complementan a
 * dependency-cruiser (`.dependency-cruiser.cjs`), que cubre las reglas de
 * dependencias entre carpetas.
 */
import { dirname, resolve, sep } from 'node:path';

export interface SourceFile {
  /** Ruta absoluta (o virtual) del archivo. */
  path: string;
  text: string;
}

const CLASS_DECL = /export\s+(?:abstract\s+)?class\s+(\w+)([^{]*)\{/g;

interface ClassInfo {
  name: string;
  heritage: string;
  file: SourceFile;
}

function classesOf(files: readonly SourceFile[]): ClassInfo[] {
  const out: ClassInfo[] = [];
  for (const file of files) {
    for (const m of file.text.matchAll(CLASS_DECL)) {
      out.push({ name: m[1], heritage: m[2], file });
    }
  }
  return out;
}

export function aggregateRoots(files: readonly SourceFile[]): ClassInfo[] {
  return classesOf(files).filter((c) => /\bextends\s+AggregateRoot\b/.test(c.heritage));
}

export function valueObjects(files: readonly SourceFile[]): ClassInfo[] {
  return classesOf(files).filter((c) => /\bimplements\b[^{]*\bValueObject\b/.test(c.heritage));
}

/** Entidades internas: heredan Entity (las raices heredan AggregateRoot). */
export function innerEntities(files: readonly SourceFile[]): ClassInfo[] {
  return classesOf(files).filter((c) => /\bextends\s+Entity\b/.test(c.heritage));
}

const SETTER = /\bset\s+\w+\s*\(/;

/** Regla 2: value objects inmutables (freeze, sin setters, campos readonly). */
export function valueObjectViolations(files: readonly SourceFile[]): string[] {
  const out: string[] = [];
  for (const vo of valueObjects(files)) {
    const { text } = vo.file;
    if (!/Object\.freeze\(this\)/.test(text)) out.push(`${vo.name}: falta Object.freeze(this)`);
    if (SETTER.test(text)) out.push(`${vo.name}: tiene setter`);
    const ctor = /constructor\s*\(([^)]*)\)/.exec(text);
    for (const param of (ctor?.[1] ?? '').split(',')) {
      if (/\b(public|private|protected)\b/.test(param) && !/\breadonly\b/.test(param)) {
        out.push(`${vo.name}: parametro de constructor no readonly (${param.trim()})`);
      }
    }
  }
  return out;
}

/** Regla 3: raices sin setters y sin referencias a otras raices (solo por ID). */
export function aggregateRootViolations(files: readonly SourceFile[]): string[] {
  const roots = aggregateRoots(files);
  const out: string[] = [];
  for (const root of roots) {
    if (SETTER.test(root.file.text)) out.push(`${root.name}: tiene setter`);
    for (const other of roots) {
      if (other.name === root.name) continue;
      if (new RegExp(`:\\s*${other.name}\\b`).test(root.file.text)) {
        out.push(`${root.name}: referencia a otra raiz (${other.name}); usar su ID`);
      }
    }
  }
  return out;
}

/** Regla 4: los puertos *Repository solo manejan raices, ids/VO o criterios. */
export function repositoryViolations(files: readonly SourceFile[]): string[] {
  const allowed = new Set([
    ...aggregateRoots(files).map((c) => c.name),
    ...valueObjects(files).map((c) => c.name),
  ]);
  const out: string[] = [];
  const ports = files.filter((f) => /Repository\b/.test(f.text) && /\/ports\//.test(f.path));
  for (const port of ports) {
    for (const imp of port.text.matchAll(/import\s+type\s*\{([^}]*)\}/g)) {
      for (const name of imp[1].split(',').map((n) => n.trim())) {
        if (name && !allowed.has(name) && !/Criteria$|^Page$/.test(name)) {
          out.push(`${port.path}: tipo no permitido en el repositorio (${name})`);
        }
      }
    }
  }
  return out;
}

/** Regla 5: los contextos bajo domain/ no dependen entre si (shared es libre). */
export function contextViolations(files: readonly SourceFile[], domainRoot: string): string[] {
  const out: string[] = [];
  const contextOf = (path: string): string | undefined => {
    const rel = path.slice(domainRoot.length + 1);
    const first = rel.split(sep)[0];
    return first === 'shared' || rel.indexOf(sep) < 0 ? undefined : first;
  };
  for (const file of files) {
    const own = contextOf(file.path);
    if (!own) continue;
    for (const imp of file.text.matchAll(/from\s+'(\.[^']*)'/g)) {
      const target = resolve(dirname(file.path), imp[1]);
      const other = target.startsWith(domainRoot + sep) ? contextOf(target) : undefined;
      if (other && other !== own) {
        out.push(`${file.path}: el contexto ${own} depende del contexto ${other}`);
      }
    }
  }
  return out;
}

/** Regla 6: entidades internas no se usan fuera del directorio de su agregado. */
export function innerEntityViolations(files: readonly SourceFile[]): string[] {
  const out: string[] = [];
  for (const entity of innerEntities(files)) {
    const home = dirname(entity.file.path);
    const base = entity.file.path.replace(/\.ts$/, '');
    for (const file of files) {
      if (dirname(file.path) === home) continue;
      for (const imp of file.text.matchAll(/from\s+'([^']*)'/g)) {
        const target = resolve(dirname(file.path), imp[1].replace(/\.js$/, ''));
        if (target === base) {
          out.push(`${file.path}: usa la entidad interna ${entity.name} fuera de su agregado`);
        }
      }
    }
  }
  return out;
}

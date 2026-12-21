import { z } from 'zod';
/**
 * [Perfil ISO 20022] Version del mensaje camt.053 soportada. La 13 es la version por
 * defecto; la 08 se mantiene para clientes CBPR+. Solo cambia el namespace: los campos
 * del subconjunto (ver docs/profiles.md) son estructuralmente iguales en ambas.
 */
export const CAMT053_VERSIONS = ['13', '08'] as const;
export type Camt053Version = (typeof CAMT053_VERSIONS)[number];
export const DEFAULT_CAMT053_VERSION: Camt053Version = '13';
/** Variable de entorno que selecciona la version emitida. */
export const CAMT053_VERSION_ENV = 'ISO20022_CAMT053_VERSION';
const versionSchema = z.enum(CAMT053_VERSIONS).default(DEFAULT_CAMT053_VERSION);
/** Namespace oficial del XSD `camt.053.001.<version>`. */
export function camt053Namespace(version: Camt053Version): string {
  return `urn:iso:std:iso:20022:tech:xsd:camt.053.001.${version}`;
}
/**
 * Lee y valida la version desde el entorno (fail-fast: llamar al arrancar / al componer el
 * adapter). Ausente => 13. Cualquier valor fuera de {13, 08} lanza Error (incluye "" y "8").
 */
export function loadCamt053Version(
  env: Readonly<Record<string, string | undefined>> = process.env,
): Camt053Version {
  const parsed = versionSchema.safeParse(env[CAMT053_VERSION_ENV]);
  if (!parsed.success) {
    throw new Error(
      `Invalid ${CAMT053_VERSION_ENV}: expected one of ${CAMT053_VERSIONS.join(', ')}`,
    );
  }
  return parsed.data;
}

/**
 * Validacion contra los XSD oficiales de `contracts/iso20022/` (solo tests). Usa `xmllint-wasm`
 * (libxml2 compilado a WebAssembly: sin binarios nativos ni `xmllint` instalado en el runner).
 */
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { validateXML } from 'xmllint-wasm';
import type { Camt053Version } from '@infrastructure/driven-adapters/iso20022/camt053-version.js';
const CONTRACTS_DIR = resolve(process.cwd(), 'contracts/iso20022');
/** Ruta del XSD oficial `camt.053.001.<version>.xsd` versionado en el repo. */
export function xsdPath(version: Camt053Version): string {
  return resolve(CONTRACTS_DIR, `camt.053.001.${version}.xsd`);
}
export function xsdAvailable(version: Camt053Version): boolean {
  return existsSync(xsdPath(version));
}
/** Errores de validacion XSD (vacio = documento valido). */
export async function validateAgainstXsd(xml: string, version: Camt053Version): Promise<string[]> {
  const result = await validateXML({
    xml: [{ fileName: 'document.xml', contents: xml }],
    schema: [{ fileName: `camt.053.001.${version}.xsd`, contents: readFileSync(xsdPath(version)) }],
    // El XSD de camt.053 pesa ~110 KB y se expande en memoria: 256 MiB de techo (4096 paginas).
    maxMemoryPages: 4096,
  });
  return result.valid ? [] : result.errors.map((e) => e.message);
}

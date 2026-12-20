/**
 * [Perfil BIAN v14] Rutas del Control Record CurrentAccountFacility del Service
 * Domain CurrentAccount (contracts/bian/CurrentAccount.yaml). Son EXACTAMENTE las
 * 4 operaciones del CR; ninguna extra (lo verifica bian-contract.test.ts).
 *
 * La ruta oficial se monta bajo `/bian/v14` (p. ej. `/bian/v14/CurrentAccount/
 * Initiate`); el contrato compara la parte oficial, sin el prefijo de montaje.
 */
export const BIAN_MOUNT_PREFIX = '/bian/v14';

export type BianOperation = 'Initiate' | 'Update' | 'Control' | 'Retrieve';

export interface BianRoute {
  method: 'POST' | 'PUT' | 'GET';
  /** Ruta oficial del YAML, con el parametro `{currentaccountid}`. */
  path: string;
  operationId: string;
  operation: BianOperation;
}

export const BIAN_ROUTES: readonly BianRoute[] = [
  {
    method: 'POST',
    path: '/CurrentAccount/Initiate',
    operationId: 'CurrentAccountFacility/Initiate',
    operation: 'Initiate',
  },
  {
    method: 'PUT',
    path: '/CurrentAccount/{currentaccountid}/Update',
    operationId: 'CurrentAccountFacility/Update',
    operation: 'Update',
  },
  {
    method: 'PUT',
    path: '/CurrentAccount/{currentaccountid}/Control',
    operationId: 'CurrentAccountFacility/Control',
    operation: 'Control',
  },
  {
    method: 'GET',
    path: '/CurrentAccount/{currentaccountid}/Retrieve',
    operationId: 'CurrentAccountFacility/Retrieve',
    operation: 'Retrieve',
  },
];

export interface BianMatch {
  route: BianRoute;
  /** Valor de `{currentaccountid}` cuando la ruta lo define. */
  currentAccountId?: string;
}

function safeDecode(segment: string): string {
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
}

const COMPILED = BIAN_ROUTES.map((route) => ({
  route,
  pattern: new RegExp(`^${route.path.replace('{currentaccountid}', '([^/]+)')}$`),
}));

/** Resuelve metodo + ruta (con o sin el prefijo de montaje) a una ruta del CR. */
export function matchBianRoute(method: string, rawPath: string): BianMatch | undefined {
  const path = rawPath.startsWith(BIAN_MOUNT_PREFIX)
    ? rawPath.slice(BIAN_MOUNT_PREFIX.length)
    : rawPath;
  for (const { route, pattern } of COMPILED) {
    if (route.method !== method.toUpperCase()) continue;
    const m = pattern.exec(path);
    if (m) {
      return { route, currentAccountId: m[1] === undefined ? undefined : safeDecode(m[1]) };
    }
  }
  return undefined;
}

import type { APIGatewayProxyEvent, APIGatewayProxyResult } from 'aws-lambda';
import { container } from '@application/composition/container.js';
import type {
  CreateAccountUseCase,
  GetAccountUseCase,
  PatchAccountUseCase,
} from '@domain/accounts/usecases/account-usecases.js';
import { CurrencyCode } from '@domain/shared/currency-code.js';
import { parseBody } from '@infrastructure/entry-points/http/request.js';
import { ok, problem, toProblem } from '@infrastructure/entry-points/http/response.js';
import { bianFacilitySchema } from './bian.dto.js';
import { toControlPatch, toCreateInput, toFacility, toUpdatePatch } from './bian-mapper.js';
import { matchBianRoute } from './bian-routes.js';

/**
 * [Perfil BIAN v14] Entry point Lambda (API Gateway proxy) con SOLO las 4 rutas del
 * CR CurrentAccountFacility (ver bian-routes.ts). Reutiliza los mismos mecanismos
 * que el entry point REST: Problem Details, headers de seguridad, enmascarado de
 * PII y casos de uso de dominio. Borrable junto con la carpeta `bian/`.
 */
export interface BianDeps {
  create: CreateAccountUseCase;
  get: GetAccountUseCase;
  patch: PatchAccountUseCase;
  /** Moneda unica del despliegue (ISO 4217). */
  currency: string;
}

export async function routeBian(
  event: APIGatewayProxyEvent,
  deps: BianDeps,
): Promise<APIGatewayProxyResult> {
  const match = matchBianRoute(event.httpMethod, event.path);
  if (!match) {
    return problem(404, 'ACC-404-000', `No route for ${event.httpMethod} ${event.path}`);
  }
  try {
    const currency = CurrencyCode.of(deps.currency);
    const id = match.currentAccountId ?? '';
    switch (match.route.operation) {
      case 'Initiate': {
        const dto = bianFacilitySchema.parse(parseBody(event));
        const account = await deps.create.execute(toCreateInput(dto, currency));
        return ok(toFacility(account.toSnapshot(), currency), 201);
      }
      case 'Update': {
        const dto = bianFacilitySchema.parse(parseBody(event));
        const account = await deps.patch.execute(id, toUpdatePatch(dto, currency));
        return ok(toFacility(account.toSnapshot(), currency));
      }
      case 'Control': {
        const dto = bianFacilitySchema.parse(parseBody(event));
        const account = await deps.patch.execute(id, toControlPatch(dto));
        return ok(toFacility(account.toSnapshot(), currency));
      }
      case 'Retrieve': {
        const account = await deps.get.execute(id);
        return ok(toFacility(account.toSnapshot(), currency));
      }
    }
  } catch (err) {
    if (err instanceof Error && (err.name === 'ZodError' || err instanceof SyntaxError)) {
      return problem(400, 'ACC-400-001', 'Validation failed');
    }
    return toProblem(err);
  }
}

/** Entry-point Lambda (API Gateway proxy) del perfil BIAN. */
export const handler = (event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult> =>
  routeBian(event, {
    create: container.useCases.create,
    get: container.useCases.get,
    patch: container.useCases.patch,
    currency: process.env.BIAN_ACCOUNT_CURRENCY ?? 'USD',
  });

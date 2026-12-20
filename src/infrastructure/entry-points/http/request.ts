import type { APIGatewayProxyEvent } from 'aws-lambda';

/** Parsea el body JSON de un evento API Gateway (soporta base64). Body vacio -> {}. */
export function parseBody(event: APIGatewayProxyEvent): unknown {
  if (!event.body) return {};
  const raw = event.isBase64Encoded
    ? Buffer.from(event.body, 'base64').toString('utf8')
    : event.body;
  return JSON.parse(raw);
}

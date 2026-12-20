import type { APIGatewayProxyEvent } from 'aws-lambda';
import { parseBody } from './request.js';

const evt = (body: string | null, isBase64Encoded = false): APIGatewayProxyEvent =>
  ({ body, isBase64Encoded }) as unknown as APIGatewayProxyEvent;

describe('parseBody', () => {
  it('body vacio -> objeto vacio', () => {
    expect(parseBody(evt(null))).toEqual({});
  });
  it('parsea JSON plano y base64', () => {
    expect(parseBody(evt('{"a":1}'))).toEqual({ a: 1 });
    const b64 = Buffer.from('{"b":2}', 'utf8').toString('base64');
    expect(parseBody(evt(b64, true))).toEqual({ b: 2 });
  });
  it('JSON invalido lanza SyntaxError', () => {
    expect(() => parseBody(evt('{'))).toThrow(SyntaxError);
  });
});

import {
  BusinessException,
  TechnicalException,
  ValidationException,
  VALIDATION_ERROR_CODE,
} from './errors.js';

describe('errors del shared kernel', () => {
  it('BusinessException expone codigo y nombre de clase', () => {
    const e = new BusinessException('ACC-404-001', 'nope');
    expect(e.code).toBe('ACC-404-001');
    expect(e.name).toBe('BusinessException');
    expect(e).toBeInstanceOf(Error);
  });

  it('TechnicalException conserva la causa', () => {
    const cause = new Error('boom');
    expect(new TechnicalException('ACC-500-002', 'x', cause).cause).toBe(cause);
  });

  it('ValidationException usa el codigo de validacion del catalogo por defecto', () => {
    expect(new ValidationException('bad').code).toBe(VALIDATION_ERROR_CODE);
    expect(new ValidationException('bad', 'ACC-400-009').code).toBe('ACC-400-009');
  });
});

import { validateRegistration, validateProfile } from '../../src/validators.js';

describe('validateRegistration', () => {
  test('accepts a name, valid email and a password of 8 or more characters', () => {
    const body = { name: 'Jane Buyer', email: 'jane@example.com', password: 'longenough' };
    expect(validateRegistration(body)).toEqual([]);
  });

  test('rejects a short password and a bad email with one message each', () => {
    const body = { name: 'Jane', email: 'not-an-email', password: 'short' };
    expect(validateRegistration(body)).toEqual([
      'email is required and must be a valid email address',
      'password is required and must be at least 8 characters',
    ]);
  });
});

describe('validateProfile', () => {
  test('accepts a name of 1 to 100 characters', () => {
    expect(validateProfile({ name: 'Jane' })).toEqual([]);
  });

  test('rejects an empty name and a name over 100 characters', () => {
    expect(validateProfile({ name: '   ' })).toEqual([
      'name is required and must be 1 to 100 characters',
    ]);
    expect(validateProfile({ name: 'x'.repeat(101) })).toEqual([
      'name is required and must be 1 to 100 characters',
    ]);
  });
});

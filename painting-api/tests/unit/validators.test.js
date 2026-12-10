import { validatePainting, validateInquiry } from '../../src/validators.js';

describe('validatePainting', () => {
  test('accepts a complete painting with all optional fields', () => {
    const painting = {
      title: 'Low Tide at Jax Beach',
      medium: 'Oil on canvas',
      width_in: 16,
      height_in: 20,
      price: 650,
      status: 'sold',
    };
    expect(validatePainting(painting)).toEqual([]);
  });

  test('accepts a price of exactly zero and missing optional sizes', () => {
    const painting = { title: 'Study', medium: 'Watercolor', price: 0 };
    expect(validatePainting(painting)).toEqual([]);
  });

  test('rejects an empty title and a negative price with one message for each', () => {
    const painting = { title: '   ', medium: 'Oil on canvas', price: -5 };
    expect(validatePainting(painting)).toEqual([
      'title is required and must be a non-empty string',
      'price is required and must be a number of 0 or more',
    ]);
  });
});

describe('validateInquiry', () => {
  test('accepts an inquiry with a valid name, email and message', () => {
    const inquiry = { name: 'Test Visitor', email: 'visitor@example.com', message: 'Is this still available?' };
    expect(validateInquiry(inquiry)).toEqual([]);
  });

  test('rejects an email address with no domain dot', () => {
    const inquiry = { name: 'Test', email: 'not-an-email', message: 'Hi' };
    expect(validateInquiry(inquiry)).toEqual([
      'email is required and must be a valid email address',
    ]);
  });

  test('rejects a painting_id that is a fraction instead of a whole number', () => {
    const inquiry = { name: 'Test', email: 'a@b.co', message: 'Hi', painting_id: 1.5 };
    expect(validateInquiry(inquiry)).toEqual([
      'painting_id, if given, must be a positive whole number',
    ]);
  });
});

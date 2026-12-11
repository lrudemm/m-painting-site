// Pure validation functions for the painting API.
// Each one takes a request body and returns an array of problems (empty = valid).
// They do not touch the database, Express or the network, so Jest can test them directly.

export const STATUSES = ['available', 'sold'];

// Basic email shape check. The server should not trust the browser's validation alone.
export const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Validates a painting payload. Returns an array of problems (empty = valid).
export function validatePainting(body) {
  const errors = [];

  if (typeof body.title !== 'string' || body.title.trim() === '') {
    errors.push('title is required and must be a non-empty string');
  }
  if (typeof body.medium !== 'string' || body.medium.trim() === '') {
    errors.push('medium is required and must be a non-empty string');
  }
  if (typeof body.price !== 'number' || !Number.isFinite(body.price) || body.price < 0) {
    errors.push('price is required and must be a number of 0 or more');
  }
  if (body.width_in !== undefined && body.width_in !== null &&
      (typeof body.width_in !== 'number' || body.width_in <= 0)) {
    errors.push('width_in, if given, must be a positive number');
  }
  if (body.height_in !== undefined && body.height_in !== null &&
      (typeof body.height_in !== 'number' || body.height_in <= 0)) {
    errors.push('height_in, if given, must be a positive number');
  }
  if (body.status !== undefined && !STATUSES.includes(body.status)) {
    errors.push(`status, if given, must be one of: ${STATUSES.join(', ')}`);
  }

  return errors;
}

// Validates an inquiry payload. Returns an array of problems (empty = valid).
export function validateInquiry(body) {
  const errors = [];

  if (typeof body.name !== 'string' || body.name.trim() === '') {
    errors.push('name is required and must be a non-empty string');
  }
  if (typeof body.email !== 'string' || !EMAIL_PATTERN.test(body.email.trim())) {
    errors.push('email is required and must be a valid email address');
  }
  if (typeof body.message !== 'string' || body.message.trim() === '') {
    errors.push('message is required and must be a non-empty string');
  }
  if (body.painting_id !== undefined && body.painting_id !== null &&
      (typeof body.painting_id !== 'number' || !Number.isInteger(body.painting_id) || body.painting_id <= 0)) {
    errors.push('painting_id, if given, must be a positive whole number');
  }

  return errors;
}

// Minimum length for a customer password. Long passwords are safer, so 8 is a floor, not a target.
export const MIN_PASSWORD_LENGTH = 8;

// Validates a registration payload. Returns an array of problems (empty = valid).
export function validateRegistration(body) {
  const errors = [];

  if (typeof body.name !== 'string' || body.name.trim() === '') {
    errors.push('name is required and must be a non-empty string');
  }
  if (typeof body.email !== 'string' || !EMAIL_PATTERN.test(body.email.trim())) {
    errors.push('email is required and must be a valid email address');
  }
  if (typeof body.password !== 'string' || body.password.length < MIN_PASSWORD_LENGTH) {
    errors.push(`password is required and must be at least ${MIN_PASSWORD_LENGTH} characters`);
  }

  return errors;
}

// Validates a profile update (the customer's own name). Returns an array of problems (empty = valid).
export function validateProfile(body) {
  const errors = [];
  if (typeof body.name !== 'string' || body.name.trim() === '' || body.name.trim().length > 100) {
    errors.push('name is required and must be 1 to 100 characters');
  }
  return errors;
}

// Validates a sale recorded by the admin. Returns an array of problems (empty = valid).
export function validatePurchase(body) {
  const errors = [];
  if (!Number.isInteger(body.user_id) || body.user_id <= 0) {
    errors.push('user_id is required and must be a positive whole number');
  }
  if (!Number.isInteger(body.painting_id) || body.painting_id <= 0) {
    errors.push('painting_id is required and must be a positive whole number');
  }
  if (body.price_paid !== undefined && body.price_paid !== null &&
      (typeof body.price_paid !== 'number' || !Number.isFinite(body.price_paid) || body.price_paid < 0)) {
    errors.push('price_paid, if given, must be a number of 0 or more');
  }
  return errors;
}

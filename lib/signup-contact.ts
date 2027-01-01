export const contactNumberError = 'Enter a valid contact number, including the area or country code.';

// A plausibility check, not a country-specific numbering plan. Keep the user's formatting.
export function isSignupContactNumber(input: unknown): boolean {
  if (typeof input !== 'string' || input.length > 40) return false;
  const phone = input.trim();
  if (!/^\+?[\d() .-]+$/.test(phone)) return false;
  const digits = phone.replace(/\D/g, '').replace(/^00/, '');
  return digits.length >= 7 && digits.length <= 15 && !/^(\d)\1+$/.test(digits);
}

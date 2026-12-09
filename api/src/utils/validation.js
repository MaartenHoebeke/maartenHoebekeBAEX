export function normalizeEmail(value) {
  return String(value || '').trim().toLowerCase();
}

export function normalizeText(value) {
  return String(value || '').trim();
}

/**
 * Validates and normalizes common person/account fields across auth, users, clients, and badgeowners.
 * Returns { error } on validation failure or { data: { firstName, lastName, email, phone, password } }.
 */
export function validatePersonFields(input, defaults = {}, { passwordRequired = false } = {}) {
  const firstName =
    input?.firstName !== undefined ? normalizeText(input.firstName) : defaults.firstName || '';
  const lastName =
    input?.lastName !== undefined ? normalizeText(input.lastName) : defaults.lastName || '';
  const email =
    input?.email !== undefined ? normalizeEmail(input.email) : normalizeEmail(defaults.email);
  const phone =
    input?.phone !== undefined ? normalizeText(input.phone) : defaults.phone || '';
  const password = input?.password !== undefined ? String(input.password) : '';

  if (!firstName || !lastName || !email || !email.includes('@')) {
    return { error: 'Voornaam, achternaam en geldig e-mailadres zijn verplicht.' };
  }

  if (passwordRequired && password.length < 6) {
    return { error: 'Geldig wachtwoord (min. 6 tekens) is verplicht.' };
  }

  if (!passwordRequired && password && password.length < 6) {
    return { error: 'Nieuw wachtwoord moet minstens 6 tekens lang zijn.' };
  }

  return {
    data: { firstName, lastName, email, phone, password }
  };
}

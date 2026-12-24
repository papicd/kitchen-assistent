const reservedEmails = new Set([
  'dragan.papic1996@gmail.com',
  'dragan.papic.czv@gmail.com',
]);

export function isReservedEmail(email: string): boolean {
  return reservedEmails.has(email.trim().toLowerCase());
}

export function isSuperAdmin(user: { email?: string; isSuperAdmin?: boolean }): boolean {
  return user.isSuperAdmin === true && typeof user.email === 'string' && isReservedEmail(user.email);
}

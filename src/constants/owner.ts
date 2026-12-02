export const OWNER_EMAIL = 'lordbeeruswastaken@gmail.com';

export function isOwnerAccount(
  email: string | null | undefined,
  emailVerified: boolean | null | undefined
): boolean {
  if (!email || emailVerified !== true) return false;
  return email.trim().toLowerCase() === OWNER_EMAIL.toLowerCase();
}

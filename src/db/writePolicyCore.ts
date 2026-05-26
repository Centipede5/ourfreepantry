export function hasWritePermission(uid: string | null, guestWritesAllowed: boolean): boolean {
  return Boolean(uid) || guestWritesAllowed;
}


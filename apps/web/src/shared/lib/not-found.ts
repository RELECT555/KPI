/** An RTK Query error that is a 404: «not found» and «not yours» are one answer (INV-1), the screen shows one state. */
export function isNotFoundError(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'status' in error && (error as { status: unknown }).status === 404;
}

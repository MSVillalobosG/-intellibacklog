export type UserRole = 'analyst' | 'admin'

/**
 * Simulated session user for the demo. Replace with the authenticated user when a backend exists.
 * Hiding menu items by role is a UI convenience only; permissions must be enforced server-side.
 */
export const currentUser = {
  name: 'Analista Demo',
  role: 'analyst' as UserRole,
}

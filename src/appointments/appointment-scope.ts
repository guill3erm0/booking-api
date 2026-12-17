import type { Principal } from '../auth/access';

export function appointmentScope(actor: Principal) {
  if (actor.role === 'ADMIN') return { businessId: actor.businessId };
  return { businessId: actor.businessId, customerId: actor.id };
}

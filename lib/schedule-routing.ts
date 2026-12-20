export type ScheduleRouting = {
  schedulerStaffId?: string;
  shareToken?: string;
  manager: 'team' | 'dealer' | 'workshop';
  dealerId: string;
  email: 'off' | 'owner' | 'dealer' | 'custom';
  address: string;
};

export function parseScheduleRouting(value: unknown): ScheduleRouting {
  const { manager, dealerId, email, address } = (value ?? {}) as Partial<ScheduleRouting>;
  if (manager !== 'team' && manager !== 'dealer' && manager !== 'workshop')
    throw new Error('Choose who will manage this maintenance.');
  if (manager === 'dealer' && (typeof dealerId !== 'string' || !dealerId.trim()))
    throw new Error('Choose a dealer or supplier.');
  if (!email || !['owner','dealer','custom','off'].includes(email)
      || (email === 'dealer' && manager !== 'dealer') || (manager === 'workshop' && email !== 'custom'))
    throw new Error('Choose a reminder recipient.');
  const target = email === 'custom' && typeof address === 'string' ? address.trim().toLowerCase() : '';
  if (email === 'custom' && (target.length > 254 || !/^[a-z0-9._%+'-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i.test(target)))
    throw new Error('Enter one valid reminder email address.');
  return { manager, dealerId: manager === 'dealer' ? dealerId!.trim() : '', email, address: target };
}

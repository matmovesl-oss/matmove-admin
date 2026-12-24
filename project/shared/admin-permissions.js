export const SECTION_GROUPS = [
  {
    label: 'Operations',
    items: [
      ['dashboard', 'Overview', '/dashboard'],
      ['dispatch', 'Dispatch Radar', '/dispatch'],
      ['orders', 'Order Management & Refunds', '/orders'],
      ['marketplace', 'Marketplace Management', '/marketplace'],
      ['concierge', 'Concierge services & enquiries', '/concierge'],
      ['travel.overview', 'Travel — Bus Capacity & Overview', '/travel?tab=overview'],
      ['travel.manifest', 'Travel — Manifest & Approvals', '/travel?tab=manifest'],
      ['travel.boarding', 'Travel — Boarding & Activation', '/travel?tab=boarding'],
      ['travel.payments', 'Travel — Fare Payments Audit', '/travel?tab=payments'],
      ['events.overview', 'Events — Flyers & Management', '/events?tab=overview'],
      ['events.sales', 'Events — Ticket Sales Audit', '/events?tab=sales'],
      ['events.checkin', 'Events — Gate Check-In & Activation', '/events?tab=checkin'],
      ['pricing', 'Vehicle Pricing', '/pricing'],
    ],
  },
  {
    label: 'Compliance',
    items: [
      ['kyc', 'KYC & Onboarding', '/kyc'],
      ['customers', 'Customer Governance', '/customers'],
      ['account-deletions', 'Account Deletion Requests', '/account-deletions'],
    ],
  },
  {
    label: 'Finance',
    items: [
      ['financials', 'Financial & Wallets', '/financials'],
      ['special', 'Refunds & Special Operations', '/special'],
      ['transactions', 'Gateway Transactions', '/transactions'],
      ['payouts', 'Payouts & Withdrawals', '/payouts'],
    ],
  },
  {
    label: 'Games',
    items: [
      ['games.overview', 'Games overview & outcomes', '/games?tab=overview'],
      ['games.players', 'Game players', '/games?tab=players'],
      ['games.entries', 'Entry payments', '/games?tab=entries'],
      ['games.winnings', 'Winnings', '/games?tab=winnings'],
      ['games.settings', 'Edit game fees & prizes', '/games?tab=settings'],
      ['games.recovery', 'Attach existing game receipts', '/games?tab=recovery'],
    ],
  },
  {
    label: 'Sports',
    items: [
      ['sports', 'Sports tournament management', '/sports'],
    ],
  },
  {
    label: 'Communications',
    items: [
      ['support', 'Customer Support inbox', '/support'],
      ['notifications', 'Send customer notifications', '/notifications'],
    ],
  },
  {
    label: 'Governance',
    items: [
      ['staff', 'Staff directory', '/staff'],
      ['careers', 'Careers & Recruitment', '/careers'],
      ['logs', 'System & Audit Logs', '/logs'],
    ],
  },
];

export const CAPABILITY_KEYS = ['customers.payroll_conversion'];
export const PERMISSION_KEYS = [...SECTION_GROUPS.flatMap(g => g.items.map(i => i[0])), ...CAPABILITY_KEYS];

export function validPermissions(value) {
  if (!Array.isArray(value) || value.length > PERMISSION_KEYS.length || value.some(p => typeof p !== 'string' || !PERMISSION_KEYS.includes(p))) {
    throw new Error('Select valid section assignments.');
  }
  const permissions = [...new Set(value)];
  if (permissions.includes('customers.payroll_conversion') && !permissions.includes('customers')) {
    throw new Error('Payroll conversion requires Customer Governance access.');
  }
  return permissions;
}

export function canAdminAccess(a, key) {
  // A removed or inactive assignment must never authorize an API request,
  // even if its old permission array is still present.
  if (!a || a.is_active !== true || a.removed_at != null) return false;
  if (a.is_owner === true) return true;
  const p = Array.isArray(a.permissions) ? a.permissions : [];
  if (key === 'games') return p.includes('games') || p.some(x => typeof x === 'string' && x.startsWith('games.'));
  if (key === 'travel') return p.includes('travel') || p.some(x => typeof x === 'string' && x.startsWith('travel.'));
  if (key === 'events') return p.includes('events') || p.some(x => typeof x === 'string' && x.startsWith('events.'));
  return (
    p.includes(key) ||
    (key.startsWith('games.') && p.includes('games')) ||
    (key.startsWith('travel.') && p.includes('travel')) ||
    (key.startsWith('events.') && p.includes('events'))
  );
}

export function homeFor(a) {
  return SECTION_GROUPS.flatMap(g => g.items).find(([key]) => canAdminAccess(a, key))?.[2] || '/access-denied';
}

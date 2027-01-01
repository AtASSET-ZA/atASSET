// Only these full owner previews are public landing pages. Example shortcuts
// and the remaining tours stay on the homepage with their existing fragments.
export const publicFeatures = [
  {
    path: '/features/asset-register',
    step: 'owner-asset-register',
    title: 'Digital Asset Register Software in South Africa',
    description: 'Organise vehicles, machinery, equipment and property by business and location. Keep photos, documents and history together and switch between asset views.',
  },
  {
    path: '/features/asset-values',
    step: 'owner-asset-values',
    title: 'Asset Values and Replacement Cost Projections',
    description: 'See how usage and condition affect projected asset values. Compare estimated selling, trade-in and auction prices with the cost of a replacement.',
  },
  {
    path: '/features/cost-management',
    step: 'owner-costs-budgets',
    title: 'Asset Cost Tracking and Budget Management',
    description: 'Connect your accounting system, track expenses across 16 categories and compare spending with each asset’s budget to decide when to repair or replace it.',
  },
  {
    path: '/features/fuel-management',
    step: 'owner-fuel',
    title: 'Fuel Management and Consumption Tracking',
    description: 'Record fuel fills against vehicles and machinery, check tank levels and compare fuel costs per kilometre or operating hour across your assets.',
  },
  {
    path: '/features/maintenance',
    step: 'owner-maintenance',
    title: 'Equipment and Vehicle Maintenance Software',
    description: 'Schedule services and checkups by date or usage. Track faults, photos and repairs for each vehicle or machine and coordinate work with your dealer.',
  },
  {
    path: '/features/asset-sharing',
    step: 'owner-asset-sharing',
    title: 'Asset Register Sharing and Access Permissions',
    description: 'Share selected asset records with trusted dealers and service providers. Decide what each business can view and which details it can update.',
  },
  {
    path: '/features/integrations',
    step: 'owner-integrations',
    title: 'Asset Integrations for Accounting, GPS and WhatsApp',
    description: 'Match supplier bills to assets by serial number or VIN, check GPS movement history and share asset and maintenance details through WhatsApp.',
  },
  {
    path: '/features/ai',
    step: 'owner-artificial-intelligence',
    title: 'AI Assistants for Asset Cost Analysis',
    description: 'Give a compatible AI assistant read-only access to your asset records. Ask about monthly costs, compare spending and prepare summaries for review.',
  },
] as const;

export type PublicFeature = typeof publicFeatures[number];

export function featureHref(step: string) {
  return publicFeatures.find(feature => feature.step === step)?.path ?? '/#' + step;
}

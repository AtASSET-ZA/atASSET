// Keep these summaries useful without the tour's demo dates, prices or screenshots.
// Each slug opens the corresponding interactive example on the public homepage.
export const homeDescription =
  'Track asset values, fuel costs and maintenance in one digital asset register. Choose what your dealers, brokers and accountants can view or update.';

export const homeFeatures = [
  {
    audience: 'Asset owners',
    overview: 'Compare running costs and asset values before you repair, replace or sell.',
    features: [
      {
        slug: 'owner-asset-register',
        name: 'Digital asset register',
        detail: 'Group vehicles, machinery, equipment and property by business or location. Switch between insurance, finance, accounting and licence views.',
      },
      {
        slug: 'owner-asset-values',
        name: 'Asset valuations',
        detail: 'Compare estimated selling, trade-in and auction prices with replacement costs. See how usage and condition affect next year’s projected value.',
      },
      {
        slug: 'owner-asset-sharing',
        name: 'Asset sharing and permissions',
        detail: 'Choose which records to share with each business and whether it can view or update them.',
      },
      {
        slug: 'owner-costs-budgets',
        name: 'Cost tracking and budgets',
        detail: 'Match expenses to individual assets and compare actual spending across 16 cost categories with your budgets.',
      },
      {
        slug: 'owner-fuel',
        name: 'Fuel management',
        detail: 'Check tank levels, record each fill and compare fuel consumption and cost per kilometre or operating hour.',
      },
      {
        slug: 'owner-maintenance',
        name: 'Maintenance scheduling',
        detail: 'Plan services and checkups by date or usage, report faults with photos and keep a repair history for each asset.',
      },
      {
        slug: 'owner-paperwork',
        name: 'Asset documents',
        detail: 'Find purchase invoices, finance agreements, insurance schedules and licence documents in the asset’s record.',
      },
      {
        slug: 'owner-integrations',
        name: 'Accounting, GPS tracking and WhatsApp',
        detail: 'Match supplier bills by serial number or VIN, check movement history and share maintenance details on WhatsApp.',
      },
      {
        slug: 'owner-artificial-intelligence',
        name: 'AI assistants',
        detail: 'Give a compatible AI assistant read-only access to compare asset costs, flag unusual spending and prepare summaries.',
      },
    ],
  },
  {
    audience: 'Dealers and suppliers',
    overview: 'Use shared records to plan workshop jobs, quote for parts and discuss trade-ins.',
    features: [
      {
        slug: 'dealer-shared-assets',
        name: 'Shared customer assets',
        detail: 'Confirm the model, serial number and service history before you prepare a quote.',
      },
      {
        slug: 'dealer-maintenance-workshop',
        name: 'Workshop maintenance',
        detail: 'Use the latest readings to plan services, request approval for repairs and track work through to completion.',
      },
      {
        slug: 'dealer-parts-stocklists',
        name: 'Parts lists and stocklists',
        detail: 'Check which parts a service needs, search supplier stocklists and send one enquiry for several items.',
      },
      {
        slug: 'dealer-valuations-trade-ins',
        name: 'Trade-in estimates',
        detail: 'Compare an estimated trade-in price with the cost of a replacement and download a valuation report for your customer.',
      },
      {
        slug: 'dealer-marketplace',
        name: 'Equipment marketplace',
        detail: 'Find used vehicles, machinery and equipment in South Africa. Compare asking prices with atASSET estimates and contact sellers on WhatsApp.',
      },
      {
        slug: 'dealer-adverts-showroom',
        name: 'Adverts and digital showroom',
        detail: 'Reuse asset photos and details to advertise stock in your showroom and on Marketplace. Track views, shares and WhatsApp clicks.',
      },
    ],
  },
  {
    audience: 'Insurance brokers',
    overview: 'Review cover, premiums and claims for each asset before renewal.',
    features: [
      {
        slug: 'insurance-shared-assets',
        name: 'Policy matching',
        detail: 'Match serial numbers to the policy schedule and check where each asset is kept and how it is used.',
      },
      {
        slug: 'insurance-cover-review',
        name: 'Insurance cover review',
        detail: 'Check the policy’s valuation basis and compare the sum insured with estimated replacement cost on the same VAT basis.',
      },
      {
        slug: 'insurance-policies-premiums',
        name: 'Policies and premiums',
        detail: 'Show clients how much each asset contributes to the total premium and review the applicable excesses.',
      },
      {
        slug: 'insurance-claims-history',
        name: 'Claims history',
        detail: 'Review open claims, repair quotes and supporting photos. Compare the claim amount, excess and final payout.',
      },
      {
        slug: 'insurance-renewals-reports',
        name: 'Policy renewals and reports',
        detail: 'Find policies due for renewal in the next 60 days and use valuation reports to discuss changes in cover.',
      },
    ],
  },
  {
    audience: 'Licensing agents',
    overview: 'Track vehicle licence expiry dates and keep renewal documents together.',
    features: [
      {
        slug: 'licensing-shared-assets',
        name: 'Vehicle registration details',
        detail: 'Search by registration number and check the VIN, engine number, registered owner and titleholder.',
      },
      {
        slug: 'licensing-upcoming-renewals',
        name: 'Licence renewal tracking',
        detail: 'Find overdue licence discs and see which vehicle licences expire in the next 60 days.',
      },
      {
        slug: 'licensing-documents',
        name: 'Licence documents',
        detail: 'Match each shared licence disc and registration certificate to the correct vehicle.',
      },
      {
        slug: 'licensing-updates',
        name: 'Renewal records',
        detail: 'With your client’s permission, upload the renewed disc and record the new expiry date in their asset register.',
      },
    ],
  },
  {
    audience: 'Finance providers',
    overview: 'Compare outstanding balances with the value of the assets securing each loan.',
    features: [
      {
        slug: 'finance-shared-assets',
        name: 'Financed assets',
        detail: 'Match the serial number to the finance agreement and check ownership, condition and usage.',
      },
      {
        slug: 'finance-asset-value-security',
        name: 'Asset value and security',
        detail: 'Compare an estimated asset value with the outstanding loan balance, checking the dates and VAT basis of both figures.',
      },
      {
        slug: 'finance-agreements',
        name: 'Finance agreements',
        detail: 'Review the interest rate, term and balloon payment alongside the original agreement.',
      },
      {
        slug: 'finance-balances-repayments',
        name: 'Balances and repayments',
        detail: 'Check the latest lender statement against the estimated balance and see when the next instalment is due.',
      },
      {
        slug: 'finance-shared-facilities',
        name: 'Shared finance facilities',
        detail: 'See which assets secure the same facility and count the outstanding balance only once.',
      },
    ],
  },
  {
    audience: 'Accountants',
    overview: 'Check fixed asset purchases, depreciation and disposals at year-end.',
    features: [
      {
        slug: 'accounting-shared-assets',
        name: 'Fixed asset register review',
        detail: 'Match each asset reference and serial number in the shared register to your client’s purchase records.',
      },
      {
        slug: 'accounting-purchases-classification',
        name: 'Purchases and classification',
        detail: 'Check the supplier, purchase date and cost against the invoice before choosing the asset class and accounting treatment.',
      },
      {
        slug: 'accounting-depreciation-book-value',
        name: 'Depreciation and book value',
        detail: 'Set the depreciation method, useful life and residual value. Estimate depreciation and record the confirmed net book value.',
      },
      {
        slug: 'accounting-asset-status-disposals',
        name: 'Asset disposals',
        detail: 'Identify fully depreciated assets still in use and record disposal dates, proceeds and references for assets sold.',
      },
      {
        slug: 'accounting-year-end-review',
        name: 'Year-end review',
        detail: 'Find book values awaiting confirmation, check supporting documents and update the register with your client’s permission.',
      },
    ],
  },
];

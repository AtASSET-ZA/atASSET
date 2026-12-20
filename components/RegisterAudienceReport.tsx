'use client';
import { audienceDisplayLabel, dealerOrSupplier } from '../lib/asset-partner-labels';
import { useId, type ReactNode } from 'react';
import InsideShareDialog from './asset-register/InsideShareDialog';
import AssetDetailIcon from './asset-register/AssetDetailIcon';
import AssetOptionIcon from './asset-register/AssetOptionIcon';
import { renderQuoteOptionIcon } from './asset-register/ShareRecipientIcons';
import type { Audience } from '../lib/register-paperwork';

const reportAudiences = [
  { id: 'Owner', tone: 'owner', description: 'All relevant asset details', icon: <AssetOptionIcon value="home" /> },
  { id: 'Dealer', tone: 'replacement_quote', description: dealerOrSupplier.description, icon: renderQuoteOptionIcon('replacement_quote') },
  { id: 'Financier', tone: 'finance', description: 'Agreements and balances', icon: renderQuoteOptionIcon('finance') },
  { id: 'Accountant', tone: 'finance', description: 'Net book values and depreciation', icon: <AssetDetailIcon kind="calculator" /> },
  { id: 'Insurer', tone: 'insurance', description: 'Cover and insured values', icon: renderQuoteOptionIcon('insurance') },
  { id: 'Licence renewal partner', tone: 'license_renewal', description: 'Registration and expiry dates', icon: renderQuoteOptionIcon('license_renewal') },
] as const satisfies ReadonlyArray<{ id: Audience; tone: string; description: string; icon: ReactNode }>;

export function AudiencePicker({ onSelect, onClose }: {
  onSelect: (audience: Audience) => void;
  onClose: () => void;
}) {
  const titleId = useId();
  return <InsideShareDialog titleId={titleId} columns={3}
    title="Who is this document for?"
    subtitle="Choose whose view to include."
    closeLabel="Close audience selection" onClose={onClose}
    options={reportAudiences.map(option => ({
      ...option, title: audienceDisplayLabel(option.id), onSelect: () => onSelect(option.id),
    }))} />;
}

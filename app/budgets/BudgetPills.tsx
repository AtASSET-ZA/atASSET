import AssetDetailIcon from '../../components/asset-register/AssetDetailIcon';
import type { budgetPosition } from '../../lib/budget-tracking';
import { categorySummary, costCategory } from '../../lib/cost-categories';
import { IconBase } from '../my-invoices/LedgerIcons';
import styles from './page.module.css';

function CategoryIcon({ value }: { value?: string }) {
  if (value === 'fuel' || value === 'fuel_slip') return (
    <IconBase><path d="M3 21h12M5 21V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v17M5 10h8m0 3h2a2 2 0 0 1 2 2v2a2 2 0 0 0 4 0V8l-4-4m1 1v3l3 2" /></IconBase>
  );
  if (value === 'repair' || value === 'service' || value === 'service_plan') return <AssetDetailIcon kind="maintenance" />;
  if (value === 'insurance' || value === 'finance') return <AssetDetailIcon kind={value} />;
  return <AssetDetailIcon kind="calculator" />;
}

type Props = {
  assetCount: number;
  categories?: readonly string[];
  position: ReturnType<typeof budgetPosition>;
};

export default function BudgetPills({ assetCount, categories, position }: Props) {
  const single = categories?.length === 1 ? categories[0] : undefined;
  const category = costCategory(single);
  const label = category && 'shortLabel' in category ? category.shortLabel : categorySummary(categories, 'All categories');
  return (
    <div className={styles.pills}>
      {assetCount > 0 ? <>
        <span><AssetDetailIcon kind="cube" />{assetCount} {assetCount === 1 ? 'asset' : 'assets'}</span>
        <span data-tone="shared">
          <IconBase><path d="m12 3 10 5-10 5L2 8zM2 12l10 5 10-5M2 16l10 5 10-5" /></IconBase>
          Shared budget
        </span>
      </> : (
        <span><CategoryIcon value={single} />{label}</span>
      )}
      {position.status !== 'on_track' && (
        <span data-tone={position.status}>
          {position.status === 'over_budget'
            ? <IconBase><circle cx="12" cy="12" r="9.5" /><path d="M12 7v6m0 4h.01" /></IconBase>
            : <AssetDetailIcon kind="alert" />}
          {position.label}
        </span>
      )}
    </div>
  );
}

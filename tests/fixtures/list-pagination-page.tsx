'use client';
// Installed temporarily by verify-list-pagination.cjs, never a production route.
import ListPagination from '../../components/ListPagination';
import { useSearchParams } from 'next/navigation';
import styles from '../../app/asset-register/page.module.css';
import dynamic from 'next/dynamic';
const Documents = dynamic(() => import('../../app/documents/documents-client'));
const Costs = dynamic(() => import('../../app/my-invoices/my-invoices-client'));
const Maintenance = dynamic(() => import('../../app/maintenance/maintenance-client'));
const Register = dynamic(() => import('../../app/asset-register/asset-register-client'));
const Fuel = dynamic(() => import('../../app/fuel/fuel-client'));

export default function AssetPickerParityPage() {
  const mode = useSearchParams().get('mode');
  if (mode === 'reference') return <OriginalPagination />;
  if (mode === 'documents') return <Documents />;
  if (mode === 'maintenance') return <Maintenance />;
  if (mode === 'register') return <Register />;
  if (mode === 'fuel') return <Fuel addedByLabel="Test owner" />;
  return <Costs budgetsPage={mode === 'budgets'} />;
}

// Shared component reference; real page fixtures below must match its rendered appearance.
function OriginalPagination() {
  return <div className={styles.page} data-original-pagination><ListPagination label="Reference pagination" itemCount={25} itemLabel="asset" page={1} pageCount={5} pageSize={6} onPageChange={() => {}} onPageSizeChange={() => {}} /></div>;
}

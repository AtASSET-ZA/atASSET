'use client';

import { useLeadDialog } from '../../../components/leads/useLeadDialog';
import WholeRowGrid from '../../../components/WholeRowGrid';
import choice from '../../maintenance/page.module.css';
import capture from '../../../components/CaptureChoiceModal.module.css';
import actions from '../../../components/MaintenanceDialog.module.css';
import styles from './AssetScanMenu.module.css';

const cards = [
  ['usage', 'Update usage', 'Enter hours or kilometres.', 'M3 18a10 10 0 1 1 18 0M12 14l5-6M12 4v2M5 9l2 1m10 0 2-1M13 14a1 1 0 1 1-2 0 1 1 0 1 1 2 0'],
  ['fuel', 'Record fuel', 'Log fuel from a tank or station.', 'M2 21h14M4 21V5q0-2 2-2h6q2 0 2 2v16M4 10h10m0 3h2q2 0 2 2v2a2 2 0 0 0 4 0V9l-5-5m2 2-1 2 2 2h2'],
  ['problem', 'Report problem', 'Report a fault or breakdown.', 'M10.2 4a2 2 0 0 1 3.6 0l8.1 14a2 2 0 0 1-1.8 3H3.9a2 2 0 0 1-1.8-3ZM12 9v5m0 3v.1'],
  ['maintenance', 'Maintenance', 'Record a service or repair.', 'M21 5.5 17 9l-2-2 3.5-4A6 6 0 0 0 11 10L3 18a2 2 0 0 0 3 3l8-8a6 6 0 0 0 7-7.5ZM3 3l4 2 1 3-3-1zM8 8l2 2m4 6 5 5 2-2-5-5'],
  ['photos', 'Photos & documents', 'Take a photo or upload files.', 'M3 7h4l2-3h6l2 3h4v13H3zM16 13a4 4 0 1 1-8 0 4 4 0 0 1 8 0'],
] as const;
const sources = [
  ['slip', 'Fuel slip', 'Record fuel bought at a fuel station.', 'M5 3h14v18l-3-2-4 2-4-2-3 2ZM8 7h8m-8 4h6m-6 4h3'],
  ['storage', 'Storage', 'Record fuel drawn from a storage tank.', 'M6 6h7a4 4 0 0 1 4 4v3a4 4 0 0 1-4 4H6a4 4 0 0 1-4-4v-3a4 4 0 0 1 4-4ZM7 6V3h5v3M6 17v3m7-3v3m4-8h2v5a1.5 1.5 0 0 0 3 0V9l-3-3'],
] as const;

export type AssetAction = typeof cards[number][0] | typeof sources[number][0];

export default function AssetScanMenu({ title, usage, meter, fuel, rights, choosingFuel, opening, onAction, onClose, gpsReady, recapture }: {
  rights?: import('../../../lib/team-access-policy').TeamPermissions;
  title: string; usage: string; meter: boolean; fuel: boolean; choosingFuel: boolean; opening?: typeof sources[number][0];
  onAction: (action: AssetAction) => void; onClose: () => void; gpsReady: boolean; recapture: () => void;
}) {
  const dialog = useLeadDialog(onClose);
  const slip = !rights || (rights.viewFuel && rights.addFuel);
  const storage = !rights || (rights.viewFuel && rights.viewFuelStorage && rights.recordFuelIssues);
  const options = choosingFuel ? sources.filter(([key]) => key === 'slip' ? slip : storage) : cards.filter(([key]) => {
    if (key === 'fuel') return fuel && (slip || storage);
    if (rights && !rights.updateLocation) return false;
    if (key === 'usage') return meter && (!rights || rights.updateUsage);
    if (key === 'photos') return !rights || rights.uploadPhotos || rights.uploadDocuments;
    return !rights || (rights.recordMaintenance && (key === 'problem' || !meter || rights.updateUsage));
  });
  return (
    <div className={`${choice.page} ${choice.modalBackdrop} ${choice.maintenanceChoiceBackdrop}`}
      role="dialog" aria-modal="true" aria-labelledby="asset-actions-title" data-website-overlay
      ref={node => { dialog.current = node; }} tabIndex={-1}>
      <section className={`${choice.formModal} ${choice.maintenanceStepModal} ${choice.schedulingDialog} ${capture.captureDialog} ${styles.menu}`}
        data-three-choices={options.length > 4 || undefined}>
        <header className={choice.modalHeader} data-modal-close-row>
          <div>
            <h2 id="asset-actions-title">{choosingFuel ? 'Record fuel' : title}</h2>
            <p className={styles.meta}>
              {choosingFuel && <span>{title}</span>}
              {usage !== 'Not tracked' && <span>{usage}</span>}
              {!choosingFuel && <button type="button" onClick={recapture}>{gpsReady ? 'GPS ready' : 'Retry GPS'}</button>}
            </p>
          </div>
          <button type="button" data-modal-close="true" aria-label="Close dialog" onClick={onClose}>×</button>
        </header>
        <div className={choice.modalDivider} />
        <div className={choice.maintenanceChoiceBody}>
          {!options.length && <p role="status">No actions are enabled for this account. Finish this scan and use the asset PIN.</p>}
          <WholeRowGrid className={`${choice.maintenanceChoiceGrid} ${capture.cards}`}>
            {options.map(([key, label, detail, path]) => (
              <button key={key} type="button" aria-disabled={Boolean(opening)} aria-busy={opening === key} className={choice.maintenanceChoiceCard} onClick={() => !opening && onAction(key)}>
                <span className={choice.maintenanceChoiceIcon}>
                  <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round"><path d={path}/></svg>
                </span>
                <strong aria-live="polite">{opening === key ? 'Opening…' : key === 'photos' && rights && !rights.uploadPhotos ? 'Upload documents' : key === 'photos' && rights && !rights.uploadDocuments ? 'Add photos' : label}</strong><small>{key === 'photos' && rights && !rights.uploadPhotos ? 'Upload PDFs.' : detail}</small>
              </button>
            ))}
          </WholeRowGrid>
        </div>
        {choosingFuel && (
          <footer className={choice.modalFooter}>
            <button type="button" data-local-step-style="" className={actions.cancelAction} onClick={onClose}>Back</button>
          </footer>
        )}
      </section>
    </div>
  );
}

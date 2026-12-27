import { StepFeedback } from '../../components/asset-register/useAssetFlowTransition';
import { ActivityFooter, ActivityToolbar } from '../../components/FuelWorkField';
import { useState, type FormEventHandler, type ReactNode, type Ref } from 'react';
import wizardStyles from '../../components/AimWizardModal.module.css';
import accountStyles from '../account/page.module.css';
import styles from './page.module.css';

type RecordingWizardProps = {
  id: string;
  title: string;
  step: string;
  subtitle: ReactNode;
  progress: ReactNode;
  question?: ReactNode;
  paymentOptions?: boolean;
  help?: string;
  busy: boolean;
  onClose: () => void;
  onSubmit?: FormEventHandler<HTMLFormElement>;
  formRef?: Ref<HTMLFormElement>;
  children: ReactNode;
  actions: ReactNode;
};

export function RecordingWizard({
  id, title, step, subtitle, progress, question, paymentOptions, help, busy, onClose, onSubmit, formRef, children, actions,
}: RecordingWizardProps) {
  const [footer, setFooter] = useState<HTMLDivElement | null>(null);
  const [toolbar, setToolbar] = useState<HTMLDivElement | null>(null);
  const storageStep = id === 'missing-fuel' || id === 'storage-delivery' || id === 'storage-movements';
  const labels: Record<string, string> = {
    details: title, levels: 'Fuel levels', usage: 'Usage and operator', activity: 'Activity',
    context: 'Location', balance: 'Tank balance', attachment: 'Supporting document',
    confirm: title, review: id === 'storage-movements' ? 'Review movement' : title,
  };
  const isSummary = step === 'confirm' || step === 'review';
  const isDecision = step === 'activity' || paymentOptions || isSummary || step === 'balance';
  return (
    <div className={`${styles.fuelSlipFlowBackdrop} ${wizardStyles.overlay} ${styles.accountFuelBackdrop}`} data-website-overlay data-page-scroll-lock data-fuel-recording>
      <form ref={formRef} data-activity-step={step === 'activity' ? true : undefined} data-fuel-slip={id === 'fuel-slip-manual' || id === 'fuel-slip-review' || undefined} data-recording-step={step} data-payment-options={paymentOptions || undefined}
        className={`${styles.formModal} ${styles.costFormModal} ${styles.fuelSlipCostFormModal} ${styles.fuelSlipWizardModal} ${styles.manualFuelSlipModal} ${isDecision ? styles.slipDecision : ''} ${wizardStyles.dialog} ${styles.accountFuelModal} ${accountStyles.modalTheme}`}
        onSubmit={onSubmit ?? (event => event.preventDefault())}
        style={storageStep ? {position: 'relative'} : undefined}
        role="dialog" aria-modal="true" aria-labelledby={id + '-title'} aria-describedby={id + '-step'}>
        {storageStep && <StepFeedback key={step} label={labels[step] ?? title} />}
        <div className={`${styles.modalHeader} ${wizardStyles.header}`}>
          <div className={wizardStyles.headerText}>
            <h2 id={id + '-title'} tabIndex={-1}>{title}</h2>
            <p id={id + '-step'} aria-live="polite">{subtitle}</p>
          </div>
          {progress}
          <button type="button" className={`${styles.closeButton} ${wizardStyles.closeButton} ${styles.accountFuelClose} ${accountStyles.modalCloseButton} ${accountStyles.passwordModalCloseButton}`}
            onClick={onClose} aria-label="Close" disabled={busy} data-modal-close="true"><span aria-hidden="true">×</span></button>
        </div>
        <div className={`${styles.modalDivider} ${wizardStyles.divider}`} />
        <div key={step} className={`${styles.formModalScrollBody} ${wizardStyles.body}`} data-fuel-slip-scroll-body="true"
          tabIndex={isSummary ? 0 : undefined}
          data-cost-work-scroll={id === 'cost-entry' && step === 'work' || undefined}
          role={isSummary ? 'region' : undefined}
          aria-labelledby={isSummary ? id + '-title' : undefined}>
          <section className={`${styles.fuelSlipWizardPanel} ${wizardStyles.panel}`}>
            {help && <div className={`${styles.fuelSlipWizardHeading} ${wizardStyles.panelHeading}`}><p>{help}</p></div>}
            {step === 'activity' ? (
              <div className={styles.activityHeading}>
                <h3 className={styles.activityQuestion}>{question}</h3>
                <div ref={setToolbar} />
              </div>
            ) : question && (
              <h3 className={styles.activityQuestion}>{question}{paymentOptions && <small>Optional</small>}</h3>
            )}
            <ActivityToolbar.Provider value={toolbar}>
              <ActivityFooter.Provider value={footer}>{children}</ActivityFooter.Provider>
            </ActivityToolbar.Provider>
          </section>
        </div>
        <div className={`${styles.modalFooter} ${wizardStyles.footer}`}>
          {step === 'activity' && <div ref={setFooter} className={styles.activityFooter} />}
          {actions}
        </div>
      </form>
    </div>
  );
}

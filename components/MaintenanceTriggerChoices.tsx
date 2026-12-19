import WholeRowGrid from './WholeRowGrid';
import CostDetailIcon from './CostDetailIcon';
import tone from './AssetChoiceTone.module.css';
import styles from '../app/maintenance/page.module.css';

type Props = {
  maintenanceType: 'service' | 'checkup';
  usageMetric: 'hours' | 'km' | 'percentage';
  onChoose: (trigger: 'date' | 'usage') => void;
};

export default function MaintenanceTriggerChoices({ maintenanceType, usageMetric, onChoose }: Props) {
  const unit = usageMetric === 'km' ? 'kilometres' : usageMetric === 'hours' ? 'machine hours' : 'usage percentage';
  return (
    <div className={styles.maintenanceChoiceBody}>
      <WholeRowGrid className={`${styles.maintenanceChoiceGrid} ${styles.maintenanceOptions}`}>
        <button className={`${styles.maintenanceChoiceCard} ${tone.card}`} data-tone="blue" type="button" onClick={() => onChoose('date')}>
          <span className={`${styles.maintenanceChoiceIcon} ${tone.icon}`} aria-hidden="true"><CostDetailIcon kind="calendar" /></span>
          <strong>By date</strong>
          <small>Choose a {maintenanceType} date.</small>
        </button>
        <button className={`${styles.maintenanceChoiceCard} ${tone.card}`} data-tone="amber" type="button" onClick={() => onChoose('usage')}>
          <span className={`${styles.maintenanceChoiceIcon} ${tone.icon}`} aria-hidden="true"><CostDetailIcon kind="usage" /></span>
          <strong>By usage</strong>
          <small>Set the {unit} for the next {maintenanceType}.</small>
        </button>
      </WholeRowGrid>
    </div>
  );
}

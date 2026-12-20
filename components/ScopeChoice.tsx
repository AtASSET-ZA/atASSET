import type { ReactNode } from 'react';
import tone from './AssetChoiceTone.module.css';
import styles from './ScopeChoice.module.css';

type Props = {
  colour: 'green' | 'red' | 'blue' | 'amber' | 'purple';
  pressed?: boolean;
  disabled?: boolean;
  icon: ReactNode;
  label: string;
  description: string;
  onClick: () => void;
};

export default function ScopeChoice({ colour, icon, label, description, pressed, disabled, onClick }: Props) {
  return (
    <button type="button" className={`${styles.option} ${tone.card}`} data-tone={colour}
      data-scope-choice aria-label={label} aria-description={description} aria-pressed={pressed} disabled={disabled} onClick={onClick}>
      <span className={`${styles.tile} ${tone.icon}`} aria-hidden="true">{icon}</span>
      <strong>{label}</strong>
      <small>{description}</small>
    </button>
  );
}

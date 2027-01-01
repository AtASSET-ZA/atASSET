import styles from './home-journey.module.css';

type Props = {
  destination: string;
  onBack: () => void;
  onHome?: () => void;
  changeRange?: boolean;
};

export default function JourneyNavigation({ destination, onBack, onHome, changeRange }: Props) {
  const hint = changeRange ? 'Change asset range' : 'Back to ' + destination;
  return (
    <div className={styles.navigation} role="group" aria-label="Page navigation" data-journey-navigation>
      <a href="/" aria-label="Home" data-tooltip="Home" onClick={event => {
        if (!onHome || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        onHome();
      }}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 10 12 2l9 8v11h-6v-8H9v8H3z" /></svg>
      </a>
      <span aria-hidden="true" />
      <button type="button" data-local-step-style onClick={onBack} aria-label={hint} data-tooltip={hint}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12h17M12 4l-8 8 8 8" /></svg>
        {changeRange ? 'Change asset range' : 'Back'}
      </button>
    </div>
  );
}

import AccountActionIcon from './AccountActionIcon';
import styles from './ai-connect/page.module.css';

export default function ConnectionEmptyState({ kind }: { kind: 'ai' | 'accounting' }) {
  return (
    <div className={styles.connectionEmpty}>
      <span><AccountActionIcon name={kind === 'ai' ? 'assistantLink' : 'calculator'} /></span>
      <h3>No active connections</h3>
      <p>{kind === 'ai'
        ? 'Connect an AI assistant to ask about your assets, costs and maintenance.'
        : 'Connect your accounting software to match supplier bills to your assets.'}</p>
    </div>
  );
}

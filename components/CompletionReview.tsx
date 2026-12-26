import type { MaintenanceWorkSnapshot } from '../lib/maintenance-catalogue';
import CostDetailIcon from './CostDetailIcon';
import styles from './MaintenanceReview.module.css';

function count(n: number, noun: string) {
  return n + ' ' + noun + (n === 1 ? '' : 's');
}

function Chevron() {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>;
}

export default function CompletionReview({ work, completedAt, reading, mechanic, provider, next }: {
  work: MaintenanceWorkSnapshot[]; completedAt: string; reading: string; mechanic: string; provider: string; next: string;
}) {
  const items = work.flatMap(group => group.items);
  const parts = items.flatMap(item => (item.parts ?? []).map(part => ({task:item.label, part})));
  const problems = items.filter(item => item.result === 'problem');
  const photos = problems.reduce((total, item) => total + (item.photos?.length ?? 0), 0);
  const date = new Date(completedAt+'T00:00:00Z').toLocaleDateString('en-GB',{dateStyle:'long',timeZone:'UTC'});
  return <section className={styles.review} aria-label="Completion review">
    <div className={styles.summary}>
      <div><CostDetailIcon kind="calendar"/><span>Completed on <strong>{date}</strong>{reading && <> at <strong>{reading}</strong></>}</span></div>
      <div><CostDetailIcon kind="person"/><span><strong>{mechanic}</strong> · {provider}</span></div>
      {next && <div><CostDetailIcon kind="clock"/><span>{next}</span></div>}
    </div>
    <details className={styles.row}>
      <summary><CostDetailIcon kind="maintenance"/><span>Work completed</span><b>{count(items.length,'task')}</b><Chevron/></summary>
      <div className={styles.content}><ul>{items.map((item,i)=><li key={i}>{item.label}{item.result === 'problem' ? ' — Problem found' : item.result === 'good' ? ' — All good' : ''}</li>)}</ul></div>
    </details>
    {parts.length > 0 && <details className={styles.row}>
      <summary><CostDetailIcon kind="parts"/><span>Parts used</span><b>{count(parts.length,'part')}</b><Chevron/></summary>
      <div className={styles.content}><ul>{parts.map(({task,part},i)=><li key={i}>{[part.name,part.brand,part.partNumber].filter(Boolean).join(' · ')} — {task}</li>)}</ul></div>
    </details>}
    {problems.length > 0 && <details className={styles.row} data-problem>
      <summary>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M12 3 2 21h20zM12 9v5m0 2v2"/></svg>
        <span>{problems.length === 1 ? 'Problem found' : 'Problems found'}</span>
        <b>{count(problems.length,'issue')}{photos > 0 && ' · '+count(photos,'photo')}</b><Chevron/>
      </summary>
      <div className={styles.content}>{problems.map((item,i)=><div key={i}>
        <strong>{item.label}</strong><div>{item.problem}</div>
        {item.photos?.map((url,index)=><a key={url} href={url} target="_blank" rel="noopener noreferrer"><img src={url} alt={item.label+' photo '+(index+1)}/></a>)}
      </div>)}</div>
    </details>}
  </section>;
}

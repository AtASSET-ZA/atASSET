import { acquisitionReport, type AcquisitionRow } from '../../../lib/discovery-report';
import styles from './page.module.css';

const channels: Record<string, string> = {
  google: 'Google', chatgpt: 'ChatGPT', gemini: 'Gemini', claude: 'Claude',
  copilot: 'Copilot', perplexity: 'Perplexity',
};

function Breakdown({ rows, group }: { rows: AcquisitionRow[]; group: 'landing' | 'source' }) {
  const groups = new Map<string, number[]>();
  for (const row of rows) {
    const key = row[group];
    const counts = [row.visits, row.starts, row.results, row.registrations, row.requests, row.paying];
    const previous = groups.get(key);
    groups.set(key, counts.map((count, index) => count + (previous?.[index] ?? 0)));
  }
  const title = group === 'landing' ? 'Entry page' : 'Source';
  return <div className={styles.tableWrap}>
    <table aria-label={'Customer acquisition by ' + title.toLowerCase()}>
      <thead><tr>{[title, 'Visits', 'Valuations started', 'Results', 'Signups', 'Paid requests', 'Paying accounts']
        .map(heading => <th scope="col" key={heading}>{heading}</th>)}</tr></thead>
      <tbody>{Array.from(groups).sort((a,b) => b[1][3] - a[1][3] || b[1][0] - a[1][0])
        .map(([key, counts]) => <tr key={key}>
          <th scope="row">{channels[key] ?? (key === '/' ? 'Homepage' : key)}</th>
          {counts.map((count, index) => <td key={index}>{count.toLocaleString('en-ZA')}</td>)}
        </tr>)}</tbody>
    </table>
  </div>;
}

export default async function Acquisition() {
  const rows = await acquisitionReport(30).catch(() => null);
  return <details className={styles.detailsSection}>
    <summary><strong>Customer acquisition · Last 30 days</strong>
      <span className={styles.disclosureLabel}><span className={styles.show}>Show details</span><span className={styles.hide}>Hide details</span></span>
    </summary>
    {rows?.length ? <>
      <Breakdown rows={rows} group="source" />
      <Breakdown rows={rows} group="landing" />
      <p className={styles.usage}>Recognised Google and AI referrals only. Visits and valuation steps count once per referred tab in a 30-minute window. Paying accounts are signups in this period with a recorded payment on an issued invoice. Payment attribution starts with this release.</p>
    </> : <p className={styles.usage}>{rows ? 'No recognised Google or AI visits in this period.' : 'Acquisition data is temporarily unavailable.'}</p>}
  </details>;
}

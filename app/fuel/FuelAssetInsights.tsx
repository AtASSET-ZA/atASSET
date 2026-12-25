import { useEffect, useState } from 'react';
import type { fuelAssetInsights } from '../../lib/fuel-report';
import styles from './page.module.css';

type Insights = ReturnType<typeof fuelAssetInsights>;
const number = (value: number) => value.toLocaleString('en-ZA', { maximumFractionDigits: 2, minimumFractionDigits: 2 });

export function FuelAssetInsights({assetId, title}: {assetId: string; title: string}) {
  const [data, setData] = useState<Insights | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, retry] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setFailed(false);
    setData(null);
    async function load() {
      const response = await fetch('/api/fuel?insightsAsset=' + encodeURIComponent(assetId), {
        credentials: 'include', cache: 'no-store', signal: controller.signal,
      });
      if (!response.ok) throw Error();
      const result: Insights = await response.json();
      if (!Array.isArray(result.metrics) || !Array.isArray(result.issues)) throw Error();
      if (!controller.signal.aborted) setData(result);
    }
    void load().catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, [assetId, attempt]);
  return <section className={styles.fuelInsights} aria-label="Asset fuel consumption" aria-live="polite">
    <h4>Fuel use · {title}</h4>
    {failed ? <p>Couldn’t load fuel use. <button type="button" className={styles.slipEditSection}
      onClick={() => retry(n => n+1)}>Try again</button></p> : !data ? <p>Checking fill history…</p> : <>
      {data.metrics.map(m => {
        const unit = m.metric === 'km' ? 'L/100 km' : 'L/hour';
        const costUnit = m.metric === 'km' ? 'km' : 'hour';
        return <div key={m.metric}>
          <p><strong>{number(m.average)} {unit} average</strong> over {m.intervals} full-to-full {m.intervals === 1 ? 'interval' : 'intervals'}
            {m.cost !== null && <> · <strong>R{number(m.cost)}/{costUnit}</strong> for {m.priced} with known costs</>}</p>
          <p className={m.high ? styles.fuelWatch : undefined}>
            {m.high && <strong>Check higher consumption. </strong>}
            Latest interval ending {new Date(m.ended).toLocaleDateString('en-GB', { timeZone:'Africa/Johannesburg', day:'numeric', month:'short', year:'numeric' })} · {number(m.rate)} {unit}
            {m.change !== null && m.baseline !== null && <> · {Math.abs(m.change) < 0.5 ? 'In line with' :
              Math.round(Math.abs(m.change)) + (m.change > 0 ? '% above' : '% below')} the previous {m.compared} intervals’ average of {number(m.baseline)} {unit}</>}
          </p>
          {m.trend.length > 1 && <p>Oldest to latest ({unit}) · {m.trend.map(number).join(' → ')}</p>}
        </div>;
      })}
      {data.issues.map(message => <p key={message} className={styles.fuelWatch}>{message}</p>)}
      <p>Uses all recorded slips and storage fills for this asset, including non-work use. Only complete intervals count.</p>
    </>}
  </section>;
}

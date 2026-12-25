import { useEffect, useState } from 'react';
import type { fuelAssetInsights } from '../../lib/fuel-report';
import styles from './page.module.css';

type Insights = ReturnType<typeof fuelAssetInsights>;
const number = (value: number) => value.toLocaleString('en-ZA', { maximumFractionDigits: 2, minimumFractionDigits: 2 });

type LinkedSlip = { id: string; assetId: string; slipNumber: string; recordStatus: string; documentDate: string; assetFuelPercentAfter: number | null };
type Props<T extends LinkedSlip> = {
  assetId: string;
  title: string;
  metric: string;
  slips: T[];
  onEdit: (slip: T) => void;
};

export function FuelAssetInsights<T extends LinkedSlip>({assetId, title, metric, slips, onEdit}: Props<T>) {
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
  }, [assetId, attempt, slips]);
  const meter = metric === 'hours' ? 'hour meter' : metric === 'km' ? 'odometer' : 'meter';
  const checks = data?.checks ?? [];
  const linked = new Map(slips.filter(s => s.assetId === assetId && s.recordStatus === 'active').map(s => [s.id, s]));
  return <section className={styles.fuelInsights} aria-label="Asset fuel consumption" aria-live="polite">
    <h4>
      <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round">
        <path d="M2 21h14M4 21V4q0-1 1-1h8q1 0 1 1v17M4 10h10m0 3h2q1 0 1 1v3a2 2 0 0 0 4 0V8l-4-4m4 7h-2V6"/>
      </svg>
      Fuel consumption · {title}
    </h4>
    {failed ? <p>Couldn’t load fuel use. <button type="button" className={styles.slipEditSection}
      onClick={() => retry(n => n+1)}>Try again</button></p> : !data ? <p>Checking fill history…</p> : <>
      {data.metrics.map(m => {
        const unit = m.metric === 'km' ? 'L/100 km' : 'L/hour';
        const costUnit = m.metric === 'km' ? 'km' : 'hour';
        return <div key={m.metric}>
          <dl className={styles.consumptionMetrics}>
            <div><dt>Average consumption</dt><dd>{number(m.average)} {unit}</dd></div>
            <div><dt>Fuel cost per {costUnit}</dt><dd>{m.cost === null ? 'Unavailable' : 'R' + number(m.cost) + '/' + costUnit}</dd>
              {m.priced < m.intervals && <small>{m.priced} of {m.intervals} intervals priced</small>}</div>
            <div><dt>{m.metric === 'km' ? 'Distance travelled' : 'Hours worked'}</dt>
              <dd>{m.usage.toLocaleString('en-ZA')} {m.metric}</dd></div>
          </dl>
          {m.high && <p className={styles.fuelWatch}>Check higher consumption · {number(m.rate)} {unit} on the latest fill interval.</p>}
        </div>;
      })}
      {(!data.metrics.length || checks.length > 0) && <div className={styles.consumptionNotice}>
        <div>
          <strong>{!data.metrics.length ? 'More information needed' : 'Some fills need attention'}</strong>
          <p>{checks.length ? checks[0].reason.replace('kilometres or hours', 'the ' + meter + ' reading')
            : 'Record two full tanks (100%) with increasing ' + meter + ' readings. Include readings for partial fills too.'}</p>
        </div>
        <details>
          <summary>Review missing information</summary>
          {!checks.length && <>
            <p>Only mark a tank as 100% if it was filled completely. If these levels are correct, record the next full fill.</p>
            <ul>{Array.from(linked.values()).map(slip => (
              <li key={slip.id}>
                <div>{slip.documentDate}{slip.slipNumber && ' · ' + slip.slipNumber}
                  <p>After filling · {slip.assetFuelPercentAfter == null ? 'Not recorded' : slip.assetFuelPercentAfter + '%'}</p>
                </div>
                <button type="button" className={styles.slipEditSection} onClick={() => onEdit(slip)}>Edit slip</button>
              </li>
            ))}</ul>
          </>}
          {checks.length > 0 && <ul>{checks.map(check => {
            const slip = check.slipId ? linked.get(check.slipId) : undefined;
            return <li key={check.id}>
              <div><strong>{check.source}{slip?.slipNumber && ' · ' + slip.slipNumber}</strong>
                {check.time !== null && ' · ' + new Date(check.time).toLocaleDateString('en-GB', {timeZone:'Africa/Johannesburg', day:'numeric', month:'short', year:'numeric'})}
                <p>{check.reason.replace('kilometres or hours', 'the ' + meter + ' reading')}</p>
                {!slip && <small>{check.slipId ? 'Find this slip in the full register.' : 'Check this fill in Fuel Storage.'}</small>}
              </div>
              {slip && <button type="button" className={styles.slipEditSection} onClick={() => onEdit(slip)}>Edit slip</button>}
            </li>;
          })}</ul>}
        </details>
      </div>}
      <details className={styles.consumptionHelp}>
        <summary>How is this calculated?</summary>
        <p>We count fuel added after a full tank up to and including the next full tank (100%), including partial fills.
          We use all recorded slips and storage fills for this asset, including non-work use.</p>
        {(data.metrics.length ? data.metrics.some(m => m.metric === 'km') : metric !== 'hours') &&
          <p>Litres divided by kilometres travelled, multiplied by 100, gives L/100 km.</p>}
        {(data.metrics.length ? data.metrics.some(m => m.metric === 'hours') : metric !== 'km') &&
          <p>Litres divided by hours worked gives L/hour.</p>}
        <p>We divide fuel cost by distance or hours for complete intervals with known costs. Fills after the last full tank count at the next full tank.</p>
        {data.metrics.map(m => {
          const unit = m.metric === 'km' ? 'L/100 km' : 'L/hour';
          return <div key={m.metric}>
          <p>{m.intervals} full-to-full {m.intervals === 1 ? 'interval' : 'intervals'} · {number(m.litres)} L</p>
          <p>

            Latest interval ending {new Date(m.ended).toLocaleDateString('en-GB', { timeZone:'Africa/Johannesburg', day:'numeric', month:'short', year:'numeric' })} · {number(m.rate)} {unit}
            {m.change !== null && m.baseline !== null && <> · {Math.abs(m.change) < 0.5 ? 'In line with' :
              Math.round(Math.abs(m.change)) + (m.change > 0 ? '% above' : '% below')} the previous {m.compared} intervals’ average of {number(m.baseline)} {unit}</>}
          </p>
          {m.trend.length > 1 && <p>Oldest to latest ({unit}) · {m.trend.map(number).join(' → ')}</p>}
        </div>;
      })}
      </details>
    </>}
  </section>;
}

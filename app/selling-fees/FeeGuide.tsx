'use client';

import { useState } from 'react';
import { bands, bandLabel, estimate, rand } from './fees';
import styles from './selling-fees.module.css';

export default function FeeGuide() {
  const [input, setInput] = useState('500,000');
  const result = estimate(input);
  const invalid = input.trim() !== '' && !result;

  return (
    <div id="fee-guide" className={styles.feeLayout}>
      <section aria-labelledby="fees-title">
        <h2 id="fees-title">Find your selling price range</h2>
        <table className={styles.table} aria-labelledby="fees-title">
          <thead><tr><th scope="col">Asset value band</th><th scope="col">Flat success fee</th></tr></thead>
          <tbody>
            {bands.map((band, index) => (
              <tr key={band.limit} aria-current={band === result?.band ? 'true' : undefined}>
                <th scope="row">{bandLabel(index)}</th>
                <td>{band.fee === null ? 'Negotiated upfront' : rand(band.fee)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className={styles.note}>Guide fees, agreed before marketing. For assets over R10 million, the fee is negotiated upfront. Excludes VAT where applicable; your quote shows the total.</p>
      </section>

      <section className={styles.summary} aria-labelledby="included-title">
        <h2 id="included-title">Included in our fee</h2>
        <ul className={styles.services}>
          <li><span aria-hidden="true">✓</span> Valuation and asking price</li>
          <li><span aria-hidden="true">✓</span> Marketing and buyer negotiations</li>
          <li><span aria-hidden="true">✓</span> Sale coordination</li>
        </ul>
        <section className={styles.example} aria-labelledby="calculator-title">
          <h3 id="calculator-title">Calculate your proceeds</h3>
          <label className={styles.price}>
            Selling price
            <span>
              R
              <input
                aria-label="Selling price in rand"
                inputMode="decimal"
                value={input}
                placeholder="Enter a price"
                onChange={event => setInput(event.target.value)}
                onFocus={event => event.target.select()}
                onBlur={() => {
                  if (result) setInput(rand(result.price).slice(1));
                }}
                aria-invalid={invalid}
                aria-describedby="fee-result"
              />
            </span>
          </label>
          <div id="fee-result" role="status" aria-atomic="true">
            {!result ? (
              <p>{invalid ? 'Enter a positive selling price with up to two decimal places.' : 'Enter a selling price to see your estimate.'}</p>
            ) : result.proceeds === null ? (
              <p>For sales over R10 million, we agree on the fee upfront. Contact us for a quote.</p>
            ) : (
              <>
                <dl>
                  <div><dt>Less our fee</dt><dd>{rand(result.band.fee!)}</dd></div>
                  <div className={styles.total}><dt>Estimated proceeds</dt><dd>{rand(result.proceeds)}</dd></div>
                </dl>
                {result.proceeds <= 0 && <p>The guide fee meets or exceeds the selling price. Contact us to discuss your sale.</p>}
              </>
            )}
          </div>
          <p>Before applicable VAT and approved extra costs.</p>
        </section>
      </section>
    </div>
  );
}

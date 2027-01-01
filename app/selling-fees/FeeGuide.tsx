'use client';

import Link from 'next/link';
import { useState, type ReactNode } from 'react';
import { bands, bandLabel, estimate, formatAmount, rand } from './fees';
import styles from './selling-fees.module.css';

type FeeGuideProps = { introduction: ReactNode; paymentTerms: ReactNode };

export default function FeeGuide({ introduction, paymentTerms }: FeeGuideProps) {
  const [input, setInput] = useState(() => formatAmount(500_000));
  const result = estimate(input);
  const invalid = input.trim() !== '' && !result;

  return (
    <div id="fee-guide" className={styles.shell}>
      <section className={styles.hero} aria-labelledby="selling-title">
        {introduction}
        <section className={styles.calculator} aria-labelledby="calculator-title">
          <h2 id="calculator-title">Calculate your proceeds</h2>
          <label className={styles.price}>
            Selling price excluding VAT
            <span>
              R
              <input
                aria-label="Selling price excluding VAT in rand"
                inputMode="decimal"
                value={input}
                placeholder="Enter a price"
                onChange={event => setInput(event.target.value)}
                onFocus={event => event.target.select()}
                onBlur={() => {
                  if (result) setInput(formatAmount(result.price));
                }}
                aria-invalid={invalid}
                aria-describedby="fee-result fee-note"
              />
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="m4 16-1 5 5-1L21 7a2 2 0 0 0 0-3l-1-1a2 2 0 0 0-3 0ZM15 5l4 4M4 16l4 4" />
              </svg>
            </span>
          </label>
          <div id="fee-result" className={styles.result} role="status" aria-atomic="true">
            {!result ? (
              <p>{invalid ? 'Enter a positive selling price with up to two decimal places.' : 'Enter a selling price to see your estimate.'}</p>
            ) : result.proceeds === null || result.band.fee === null ? (
              <p>For sales over R 10 million, we agree on the fee upfront. Contact us for a quote.</p>
            ) : (
              <>
                <dl>
                  <div><dt>Less our fee</dt><dd>{rand(result.band.fee)}</dd></div>
                  <div className={styles.total}>
                    <dt>Estimated proceeds</dt>
                    <dd className={Number.isInteger(result.proceeds) ? undefined : styles.withCents}>
                      {rand(result.proceeds)}
                    </dd>
                  </div>
                </dl>
                {result.proceeds <= 0 && <p>The guide fee meets or exceeds the selling price. Contact us to discuss your sale.</p>}
              </>
            )}
          </div>
          <p id="fee-note" className={styles.note}>Before applicable VAT and approved extra costs.</p>
          <Link href="/contact-us" className={styles.primary}>Discuss your asset sale</Link>
        </section>
      </section>

      <section className={styles.schedule} aria-labelledby="fees-title">
        <h2 id="fees-title">Asset sale fees</h2>
        <p>Your flat fee is agreed before marketing begins.</p>
        <table className={styles.table} aria-labelledby="fees-title" aria-describedby="fee-terms">
          <thead><tr><th scope="col">Selling price excluding VAT</th><th scope="col">Flat success fee</th></tr></thead>
          <tbody>
            {bands.map((band, index) => (
              <tr key={band.limit} aria-current={band === result?.band ? 'true' : undefined}>
                <th scope="row">{bandLabel(index)}</th>
                <td>{band.fee === null ? 'Negotiated upfront' : rand(band.fee)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p id="fee-terms" className={styles.note}>Enter the price excluding VAT. atASSET adds no VAT to its fee.</p>
        {paymentTerms}
      </section>
    </div>
  );
}

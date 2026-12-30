'use client';

import { useId } from 'react';
import type { BillingPlan } from '../../lib/billing-shared';
import { ownerPackageOptions, rand } from '../../lib/hosting-pricing';
import styles from '../home-owner-packages.module.css';

export type OwnerPackage = ReturnType<typeof ownerPackageOptions>[number];
export const trialUrl = '/auth?accountType=owner&offer=free#signup';

export function Arrow() {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden="true">
    <path d="M2 12h19m-8-8 8 8-8 8" />
  </svg>;
}

// The faces share a 30° isometric grid. Draw the far pieces of each layer first.
export function Cubes({ index }: { index: number }) {
  const id = useId();
  const layers = [[1], [2], [2, 1], [3, 2, 1]][index];
  const zoom = [1.82, 1.27, 1.2, .87][index];
  return <svg className={styles.cubes} viewBox="0 0 184 124" aria-hidden="true">
    <defs>
      <radialGradient id={id + 'shadow'}>
        <stop stopColor="#003527" stopOpacity=".34"/><stop offset="1" stopColor="#006635" stopOpacity="0"/>
      </radialGradient>
      <linearGradient id={id + 'lid'} x1=".04" y1=".7" x2=".96" y2=".25">
        <stop stopColor="#d2ffda"/><stop offset=".45" stopColor="#5ae897"/><stop offset="1" stopColor="#00a35e"/>
      </linearGradient>
      <linearGradient id={id + 'side'} x1=".75" y1="0" x2=".45" y2="1">
        <stop stopColor="#05a663"/><stop offset=".32" stopColor="#006f45"/>
        <stop offset=".86" stopColor="#003c2b"/><stop offset="1" stopColor="#00734a"/>
      </linearGradient>
      <linearGradient id={id + 'front'} x1=".1" y1="0" x2=".4" y2="1">
        <stop stopColor="#65f19d"/><stop offset=".23" stopColor="#11bb68"/>
        <stop offset=".86" stopColor="#006339"/><stop offset="1" stopColor="#04844b"/>
      </linearGradient>
      <g id={id + 'cube'} strokeLinejoin="round" strokeWidth=".7" stroke="#007046">
        <path fill={`url(#${id}front)`} d="M0 0 -20 -11.55V-34.65L0 -23.1Z"/>
        <path fill={`url(#${id}side)`} d="M0 0 20 -11.55V-34.65L0 -23.1Z"/>
        <path fill={`url(#${id}lid)`} d="M0 -23.1 -20 -34.65 0 -46.2 20 -34.65Z"/>
        <path fill="#effff5" opacity=".26" stroke="none" d="M-20 -34.65 0 -46.2 12 -39.27Q-2 -38 -9 -28.3Z"/>
        <path fill="#effff5" opacity=".14" stroke="none" d="M-20 -34.65 0 -23.1V-19Q-10 -24 -20 -21Z"/>
        <path fill="none" stroke="#9fffd7" opacity=".43" strokeWidth=".4" d="M4 -2.31v-23.1M8 -4.62v-23.1M12 -6.93v-23.1M16 -9.24v-23.1M0 -4.62l20 -11.55M0 -9.24l20 -11.55M0 -13.86l20 -11.55M0 -18.48l20 -11.55"/>
        <path fill="none" stroke="#e8fff0" strokeWidth=".9" d="M-20 -34.65 0 -23.1 20 -34.65M0 -23.1V-.4"/>
      </g>
    </defs>
    <ellipse cx="92" cy="99" rx={index === 0 ? 51 : 69} ry="16" fill={`url(#${id}shadow)`}/>
    <g transform={`translate(92,${[102, 108, 111, 114][index]}) scale(${zoom})`}>
      {layers.map((width, level) => <g key={level} className={styles.layer}>
        {Array.from({ length: width * width }, (_, n) => {
          const x = n % width;
          const y = Math.floor(n / width);
          return <use key={n} href={'#' + id + 'cube'} x={(x - y) * 22}
            y={(x + y - width * 2 + 2) * 12.7 - level * 37} />;
        })}
      </g>)}
    </g>
  </svg>;
}

export function Branches({ count }: { count: 1 | 2 | 4 }) {
  const points = count === 4 ? [185, 575, 965, 1355] : count === 2 ? [252, 788] : [520];
  const centre = count === 4 ? 770 : 520;
  return <svg className={styles.branches} aria-hidden="true" fill="currentColor"
    viewBox={`0 0 ${centre * 2} 86`}>
    <g stroke="currentColor" strokeWidth="3.8" strokeLinecap="round" fill="none">
      <path pathLength={1} d={`M${centre} 10V${count === 1 ? 86 : 43}`}/>
      {count > 1 && points.map((x, index) => {
        const outer = index === 0 || index === count - 1;
        const inset = x < centre ? 22 : -22;
        return <path key={x} className={outer ? styles.arm : styles.twig} pathLength={1}
          d={outer ? `M${centre} 43H${x + inset}Q${x} 43 ${x} 65V86` : `M${x} 43V86`}/>;
      })}
    </g>
    <circle cx={centre} cy="10" r="8"/>
    <g className={styles.nodes}>
      {points.map(x => <circle key={x} cx={x} cy={86} r="8"/>)}
    </g>
  </svg>;
}

export function OwnerRanges({ packages, onSelect }: {
  packages: OwnerPackage[];
  onSelect: (index: number) => void;
}) {
  return <>
    <Branches count={4}/>
    <div className={styles.ranges} role="group" aria-label="Number of active assets">
      {[...packages, null].map((item, index) => {
        const rate = item?.monthly ?? item?.annual;
        return <button key={index} className={styles.card} type="button" data-owner-range={index} onClick={() => onSelect(index)}>
          <Cubes index={index}/>
          <strong className={styles.range}>{item?.range ?? '301+'} assets</strong>
          {rate ? <>
            <span className={styles.price}><b>{rand(rate.amountCents)}</b> / {item?.monthly ? 'month' : 'year'}</span>
            {item?.monthly && item.annual && <span>or <strong>{rand(item.annual.amountCents)}</strong> / year</span>}
          </> : <>
            <strong className={styles.quote}>{item ? 'Contact us' : 'Custom quote'}</strong>
            <span>{item ? 'Ask about availability' : 'Tailored to your asset count'}</span>
          </>}
          <Arrow/>
        </button>;
      })}
    </div>
  </>;
}

export function PeriodCards({ audience, item, selected, onSelect }: {
  audience: 'owner' | 'business';
  item: Pick<OwnerPackage, 'monthly' | 'annual' | 'saving'>;
  selected?: BillingPlan;
  onSelect: (offer: BillingPlan) => void;
}) {
  return <div role="group" aria-label={audience === 'owner' ? 'Owner billing period' : 'Business billing period'} className={styles.periods}>
    {[item.monthly, item.annual].map(offer => {
      if (!offer) return null;
      const yearly = offer.interval === 'annual';
      const checked = offer === selected;
      return <button type="button" key={offer.key} className={styles.card}
        data-owner-period={audience === 'owner' ? offer.interval : undefined}
        data-business-period={audience === 'business' ? offer.interval : undefined}
        aria-pressed={checked} onClick={() => onSelect(offer)}>
        <span className={styles.check}>{checked && <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.7">
          <path d="m5 12 4 4 10-10"/>
        </svg>}</span>
        <strong className={styles.range}>{yearly ? 'Yearly' : 'Monthly'}</strong>
        <span className={styles.price}><b>{rand(offer.amountCents)}</b> / {yearly ? 'year' : 'month'}</span>
        {!yearly && <span>{rand(offer.amountCents * 12)} over 12 months</span>}
        {yearly && item.saving > 0 && <strong className={styles.saving}>Save {rand(item.saving)} a year</strong>}
      </button>;
    })}
  </div>;
}

export function OwnerPeriods({ item, selected, onSelect }: {
  item?: OwnerPackage;
  selected?: BillingPlan;
  onSelect: (offer: BillingPlan) => void;
}) {
  const both = item?.monthly && item.annual;
  return <>
    <Branches count={both ? 2 : 1}/>
    {item && (item.monthly || item.annual) ? <PeriodCards audience="owner" item={item} selected={selected} onSelect={onSelect}/> : <div className={styles.enterprise}>
      <Cubes index={3}/>
      <div>
        <h3>{item ? 'Contact us for pricing' : 'Get a custom quote'}</h3>
        <p>Tell us how many assets you manage and what support you need, if any.</p>
      </div>
    </div>}
  </>;
}

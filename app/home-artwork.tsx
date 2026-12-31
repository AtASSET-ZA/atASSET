import Image from 'next/image';
import { type CSSProperties, useEffect, useId, useRef, useState } from 'react';
import styles from './home-artwork.module.css';

// Trace in source pixels so the mesh, rear wheel and pickup stay aligned at
// any canvas scale. The underlying artwork remains visible throughout the scan.
function LoadBed() {
  const id = useId();
  const surface = 'M958 390L1482 384Q1495 402 1493 418L1492 530Q1488 592 1462 615L1381 641Q1368 506 1309 509C1202 505 1222 670 1184 663Q1159 660 1130 666L947 684Z';
  return <svg viewBox="0 0 1536 1024" className={styles.scan} aria-hidden="true" fill="none">
    <defs>
      <clipPath id={id + 'panel'}><path d={surface}/></clipPath>
      <linearGradient id={id + 'paint'} x1=".04" y1=".02" x2=".28" y2=".84">
        <stop stopColor="#14a872"/><stop offset=".28" stopColor="#057751"/>
        <stop offset=".73" stopColor="#036846"/><stop offset=".83" stopColor="#0a8456"/><stop offset="1" stopColor="#034832"/>
      </linearGradient>
    </defs>
    <g clipPath={`url(#${id}panel)`}>
      <path d={surface} fill={`url(#${id}paint)`} fillOpacity=".94"/>
      <g stroke="#c7ffe0" strokeWidth="1.7" opacity=".78">
        {Array.from({length: 26}, (_, i) => <path key={i} transform={`translate(${956 + i * 22} 0)`}
          d="M0 380q15 28 13 53l-2 164q-2 38-22 96"/>)}
        {Array.from({length: 15}, (_, i) => <path key={i} d={`M950 ${397 + i * 21}L1500 ${392 + i * 15.6}`}/>)}
      </g>
      <g stroke="#dcffeb" strokeWidth="3">
        <path d="M1182 665C1209 613 1200 502 1300 500Q1374 498 1388 643M978 418L1495 412M982 609L1220 586"/>
        <rect x="1225" y="433" width="44" height="60" rx="12"/>
        <path d="M1495 411L1461 500Q1459 532 1495 526" fill="#045439"/>
      </g>
    </g>
    <g stroke="#0ba568" strokeWidth="9" strokeLinecap="round" opacity=".8">
      <path d="M903 198Q966 201 988 390L1480 383M967 235L1454 261Q1473 264 1468 379M974 282L1493 296M982 332L1494 341M1214 377V269Q1218 250 1230 250"/>
    </g>
    <g stroke="#b7ffda" strokeWidth="2.4" transform="rotate(2 1286 683)">
      <path fill="#005038" fillOpacity=".78" d="M1280 555C1380 556 1380 795 1290 805L1250 804C1143 802 1168 579 1233 554Z"/>
      {[1, .88, .69, .59, .41, .17].map(size =>
        <ellipse key={size} cx="1288" cy="681" rx={67 * size} ry={123 * size}/>)}
      {Array.from({length: 24}, (_, i) => <path key={i} d="M0 78V123" transform={`translate(1288 681) scale(.545 1) rotate(${i * 15})`}/>)}
    </g>
  </svg>;
}

// Trace the load bed in the original photograph's coordinates. The wheel arch
// cuts out the entire tyre so the rim, tread and contact shadow stay photographic.
function CardLoadBed() {
  const id = useId();
  const surface = 'M978 391L1481 385Q1492 400 1493 416L1462 500Q1461 530 1493 525Q1488 582 1462 615L1381 641C1368 544 1348 509 1309 509C1202 505 1222 670 1184 665Q1159 660 1130 666L972 681Q995 652 988 592L990 479Z';
  const rack = 'M904 199Q959 198 988 388L1478 382M966 234L1454 261Q1474 262 1471 378M974 282L1490 297M985 330L1490 340M1213 378V272Q1213 255 1230 255M1430 264V376';
  return <svg viewBox="0 0 1536 1024" className={styles.scan} aria-hidden="true" fill="none">
    <defs>
      <clipPath id={id + 'panel'}><path d={surface}/></clipPath>
      <linearGradient id={id + 'paint'} x1=".04" y1=".02" x2=".28" y2=".84">
        <stop stopColor="#19a06b"/><stop offset=".26" stopColor="#05714a"/>
        <stop offset=".72" stopColor="#02653f"/><stop offset=".83" stopColor="#0a8959"/><stop offset="1" stopColor="#003521"/>
      </linearGradient>
    </defs>
    <g clipPath={`url(#${id}panel)`}>
      <path d={surface} fill={`url(#${id}paint)`} fillOpacity=".97"/>
      <g stroke="#c7ffe0" strokeWidth="1.75" opacity=".72">
        {Array.from({length: 25}, (_, i) => <path key={i} transform={`translate(${975 + i * 22} 0)`}
          d="M0 380q15 28 13 53l-2 151q-1 16-6 20t-16 88"/>)}
        {Array.from({length: 15}, (_, i) => <path key={i} d={`M970 ${397 + i * 21}L1500 ${392 + i * 15.6}`}/>)}
      </g>
      <g stroke="#abffcd" strokeWidth="2.5" opacity=".9">
        {[0, 8, 16].map(offset => <path key={offset} transform={`translate(0 -${offset})`}
          d="M1178 681C1209 613 1200 506 1300 506Q1374 503 1387 649"/>)}
        <path d="M978 418L1495 412M982 609L1202 589"/>
        <rect x="1225" y="433" width="44" height="60" rx="12"/>
      </g>
    </g>
    <g strokeLinecap="round" opacity=".85">
      <path d={rack} stroke="#007b44" strokeWidth="14" />
      <path d={rack} stroke="#66d99f" strokeWidth="2" transform="translate(0 -5)" />
    </g>
  </svg>;
}

// Public examples for the demo Hilux, independent of the visitor's register.
const symbols = [
  {
    title: 'Asset Value', preview: 'Asset Values', href: '#owner-asset-values',
    detail: <><strong>R272 723</strong> incl. VAT</>,
    x: 246, y: 88, dotX: 360, dotY: 412,
    line: 'M360 412V343Q360 312 313 301T248 248V170', icon: 'M2 19 10 11 15 15 23 5M16 5H23V12',
  },
  {
    title: 'Paperwork', preview: 'Paperwork', href: '#owner-paperwork',
    detail: <>Licence expires in <b>24 days</b></>,
    x: 1331, y: 88, dotX: 1160, dotY: 342,
    line: 'M1160 342V164Q1160 88 1219 88H1255', icon: 'M6 2H14L20 8V22H4V2ZM14 2V8H20M8 12H16M8 16H16',
  },
  {
    title: 'Maintenance', preview: 'Maintenance', href: '#owner-maintenance',
    detail: <>Next service in <b>1 200 km</b></>,
    x: 1331, y: 1084, dotX: 1124, dotY: 727,
    line: 'M1124 727V1032Q1124 1084 1177 1084H1250',
    icon: 'M21 5A6 6 0 0 1 14 13L6 21A2.5 2.5 0 0 1 2.5 17.5L10.5 9.5A6 6 0 0 1 18 2L14 6L17 9Z',
  },
];

function Connections() {
  const id = useId();
  const [active, setActive] = useState<{ index: number; pinned: boolean } | null>(null);
  const opened = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!active) return;
    const outside = (event: PointerEvent) => {
      if (!opened.current?.contains(event.target as Node)) setActive(null);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      if (opened.current?.contains(document.activeElement)) {
        opened.current.querySelector('button')?.focus({ preventScroll: true });
      }
      setActive(null);
    };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', escape);
    };
  }, [active]);

  return <>
    <svg className={styles.connections} viewBox="0 0 1536 1152" aria-hidden="true" fill="none"
      stroke="currentColor" strokeLinecap="round" strokeLinejoin="round">
      {symbols.map(({ title, line, dotX, dotY }, index) => (
        <g key={title} className={active?.index === index ? styles.highlight : undefined}>
          <path className={styles.lead} pathLength="1" d={line} strokeWidth="5" />
          <circle cx={dotX} cy={dotY} r="13" fill="currentColor" stroke="var(--paper)" strokeWidth="4" />
        </g>
      ))}
    </svg>
    {symbols.map(({ title, icon, detail, href, preview, x, y }, index) => {
      const open = active?.index === index;
      const panelId = id + '-' + index;
      return (
        <div key={title} ref={open ? opened : null} className={styles.hotspot}
          data-side={x < 768 ? 'left' : 'right'}
          style={{ '--x': x / 1536 * 100 + '%', '--y': y / 1152 * 100 + '%' } as CSSProperties}
          onPointerEnter={event => {
            if (event.pointerType === 'mouse' && !open) setActive({ index, pinned: false });
          }}
          onPointerLeave={() => { if (open && !active.pinned) setActive(null); }}
          onBlur={event => {
            if (open && !event.currentTarget.contains(event.relatedTarget)) setActive(null);
          }}>
          <button type="button" className={styles.trigger} aria-label={title}
            aria-expanded={open} aria-controls={open ? panelId : undefined}
            onClick={() => setActive(open && active.pinned ? null : { index, pinned: true })}>
            <span className={styles.badge}>
              <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor"
                strokeWidth="1.95" strokeLinecap="round" strokeLinejoin="round">
                <path d={icon} />
              </svg>
            </span>
          </button>
          {open && (
            <a id={panelId} href={href} className={styles.panel} aria-label={'Explore ' + preview}
              aria-describedby={panelId + '-detail'}>
              <span className={styles.card}>
                <span className={styles.title}>{title}</span>
                <span id={panelId + '-detail'} className={styles.detail}>{detail}</span>
                <span className={styles.explore}>Explore
                  <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.8">
                    <path d="M2 12H21M13 4L21 12L13 20" />
                  </svg>
                </span>
              </span>
            </a>
          )}
        </div>
      );
    })}
  </>;
}

export function Hilux({ hero = false }: { hero?: boolean }) {
  const Wrapper = hero ? 'div' : 'span';
  return <Wrapper className={hero ? styles.hero : styles.truck}>
    <span className={styles.vehicle}>
      <Image priority={hero} unoptimized src="/home/digital-hilux.webp" width={1536} height={1024}
        alt={hero ? 'A Toyota Hilux becoming a digital record of its value, paperwork and maintenance.' : ''} />
      {hero ? <LoadBed/> : <CardLoadBed/>}
    </span>
    {hero && <Connections/>}
  </Wrapper>;
}

export function RoleArtwork({ image, paired = false }: { image: string; paired?: boolean }) {
  return <span className={styles.roleImage} aria-hidden="true">
    {image === 'asset-owners' ? <Hilux/> :
      image === 'dealers' ?
        <Image className={styles.gear} width={paired ? 1000 : 720} height={760}
          src={paired ? '/home/gear-pair.webp' : '/home/gear-single.webp'} unoptimized alt="" /> :
        <span className={styles.product}>
          <Image width={887} height={887} src={`/home/${image}.webp`} unoptimized alt="" />
          <span className={styles.mesh}/>
        </span>}
  </span>;
}

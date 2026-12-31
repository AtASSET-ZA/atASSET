import Image from 'next/image';
import { type CSSProperties, useEffect, useId, useRef, useState } from 'react';
import styles from './home-artwork.module.css';

// Trace the load bed in the original photograph's coordinates. The wheel arch
// cuts out the entire tyre so the rim, tread and contact shadow stay photographic.
function LoadBed() {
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

const artWidth = 750;
const artHeight = 596;
const previewMs = 5000;

// Public Hilux examples from the owner tour. No account or register lookup.
const symbols = [
  {
    title: 'Licence', preview: 'Paperwork', href: '#owner-paperwork',
    detail: <>Expires in <b>24 days</b></>,
    x: 134, y: 70, dotX: 284, dotY: 207,
    line: 'M134 70H234Q262 70 262 98V180Q262 198 284 207',
    icon: <>
      <circle cx="12" cy="12" r="10.8" />
      <path d="M7.2 14.8v-3.2l1.9-4.8h5.8l1.9 4.8v3.2M7.6 10.4h8.8M7.2 13.9h9.6M9.6 17.7h4.8" />
      <path d="M7.7 10H6.5M16.3 10h1.2M8.9 12.2h.1M15 12.2h.1" />
    </>,
  },
  {
    title: 'Fuel', preview: 'Fuel Management', href: '#owner-fuel',
    detail: <b>8.33 L/100 km</b>,
    x: 671, y: 70, dotX: 529, dotY: 272,
    line: 'M671 70V252Q671 272 651 272H529',
    icon: <path d="M3 22h13M4 22V3a1 1 0 0 1 1-1h8a1 1 0 0 1 1 1v19M4 10h10M14 13h1a2 2 0 0 1 2 2v4a2 2 0 0 0 4 0V9l-3-3m0 0v3a1 1 0 0 0 1 1h2" />,
  },
  {
    title: 'Asset Value', preview: 'Asset Values', href: '#owner-asset-values',
    detail: <><b>R272 723</b> incl. VAT</>,
    x: 134, y: 540, dotX: 134, dotY: 369,
    line: 'M134 540V369',
    icon: <path d="M2 19 10 11 14 15 22 5M16 5H22V11" />,
  },
  {
    title: 'Maintenance', preview: 'Maintenance', href: '#owner-maintenance',
    detail: <>Service in <b>6 323 km</b></>,
    x: 671, y: 540, dotX: 494, dotY: 354,
    line: 'M671 540H515Q494 540 494 519V354',
    icon: <path d="M21.4 5.3a6.6 6.6 0 0 1-8.1 8.6l-7 7a2.4 2.4 0 0 1-3.4-3.4l7-7a6.6 6.6 0 0 1 8.6-8.1L14 6.9l.7 2.2 2.2.7z" />,
  },
];

type Preview = { index: number; mode: 'auto' | 'hover' | 'pinned' | 'focus' };

function Connections() {
  const id = useId();
  const [active, setActive] = useState<Preview | null>(null);
  const [paused, setPaused] = useState(false);
  const [visible, setVisible] = useState(false);
  const opened = useRef<HTMLDivElement>(null);
  const playback = useRef<HTMLButtonElement>(null);
  const lines = useRef<SVGSVGElement>(null);

  useEffect(() => {
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const canvas = lines.current!.closest('[data-website-canvas]');
    let onScreen = false;
    const sync = () => {
      setVisible(onScreen && !document.hidden && !motion.matches && !canvas?.hasAttribute('inert'));
      if (motion.matches) setActive(current => current?.mode === 'auto' ? null : current);
    };
    const observer = new IntersectionObserver(([entry]) => {
      onScreen = entry.intersectionRatio >= .75;
      sync();
    }, { threshold: .75 });
    // The rotation prompt covers the website on a phone's first visit.
    const prompt = new MutationObserver(sync);
    if (canvas) prompt.observe(canvas, { attributes: true, attributeFilter: ['inert'] });
    observer.observe(lines.current!);
    motion.addEventListener('change', sync);
    document.addEventListener('visibilitychange', sync);
    return () => {
      observer.disconnect();
      prompt.disconnect();
      motion.removeEventListener('change', sync);
      document.removeEventListener('visibilitychange', sync);
    };
  }, []);

  useEffect(() => {
    // Give the complete illustration a turn before opening the first preview.
    if (!visible || paused || (active && active.mode !== 'auto')) return;
    const timer = window.setTimeout(() => {
      setActive({ index: ((active?.index ?? -1) + 1) % symbols.length, mode: 'auto' });
    }, previewMs);
    return () => window.clearTimeout(timer);
  }, [active, paused, visible]);

  useEffect(() => {
    const dismiss = () => {
      setPaused(true);
      setActive(null);
    };
    const outside = (event: PointerEvent) => {
      const target = event.target as Node;
      if (opened.current && !opened.current.contains(target) && !playback.current?.contains(target)) dismiss();
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || !opened.current) return;
      if (opened.current.contains(document.activeElement)) {
        opened.current.querySelector('button')?.focus({ preventScroll: true });
      }
      dismiss();
    };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', escape);
    };
  }, []);

  const playbackLabel = paused ? 'Play Hilux previews' : 'Pause Hilux previews';
  return <>
    <svg ref={lines} className={styles.connections} viewBox={`0 0 ${artWidth} ${artHeight}`} aria-hidden="true" fill="none"
      stroke="currentColor" strokeLinecap="round" strokeLinejoin="round">
      {symbols.map(({ title, line, dotX, dotY }, index) => (
        <g key={title} className={active?.index === index ? styles.highlight : undefined}>
          <path className={styles.lead} pathLength="1" d={line} strokeWidth="3.2" />
          <circle cx={dotX} cy={dotY} r="8" fill="currentColor" stroke="var(--paper)" strokeWidth="2" />
        </g>
      ))}
    </svg>
    <button ref={playback} type="button" className={styles.playback} aria-label={playbackLabel} title={playbackLabel}
      data-waiting={!active && !paused || undefined}
      onClick={() => {
        setPaused(!paused);
        if (paused) setActive({ index: active?.index ?? 0, mode: 'auto' });
      }}>
      <svg viewBox="0 0 24 24" aria-hidden="true" fill="currentColor">
        <path d={paused ? 'M6 3L21 12 6 21Z' : 'M5 4h5v16H5zM14 4h5v16H14z'} />
      </svg>
    </button>
    {symbols.map(({ title, icon, detail, href, preview, x, y }, index) => {
      const open = active?.index === index;
      const panelId = id + '-' + index;
      return (
        <div key={title} ref={open ? opened : null} className={styles.hotspot}
          data-side={x < artWidth / 2 ? 'left' : 'right'}
          style={{ '--x': x / artWidth * 100 + '%', '--y': y / artHeight * 100 + '%' } as CSSProperties}
          onPointerEnter={event => {
            if (event.pointerType === 'mouse' && active?.mode !== 'pinned' && active?.mode !== 'focus') {
              setActive({ index, mode: 'hover' });
            }
          }}
          onPointerLeave={() => { if (open && active.mode === 'hover') setActive(null); }}
          onFocus={event => {
            if (event.target.matches(':focus-visible') && !(open && active.mode === 'pinned')) {
              setPaused(true);
              setActive({ index, mode: 'focus' });
            }
          }}
          onBlur={event => {
            if (open && !event.currentTarget.contains(event.relatedTarget)) setActive(null);
          }}>
          <button type="button" className={styles.trigger} aria-label={title}
            aria-expanded={open} aria-controls={open ? panelId : undefined}
            onClick={() => {
              setPaused(true);
              setActive(open && active.mode === 'pinned' ? null : { index, mode: 'pinned' });
            }}>
            <span className={styles.badge}>
              <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor"
                strokeWidth={title === 'Licence' ? 1.45 : 1.95} strokeLinecap="round" strokeLinejoin="round">
                {icon}
              </svg>
            </span>
          </button>
          {open && (
            <a id={panelId} href={href} className={styles.panel} aria-label={'Explore ' + preview}
              aria-describedby={panelId + '-detail'}>
              <span className={styles.card}>
                <span className={styles.title}>{title}</span>
                <span id={panelId + '-detail'} className={styles.detail}>{detail}</span>
                <span className={styles.explore}>Explore</span>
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
        alt={hero ? 'A Toyota Hilux becoming a digital record of its licence, fuel, value and maintenance.' : ''} />
      <LoadBed/>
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

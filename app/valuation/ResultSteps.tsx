import { useEffect, useRef, useState, type ReactNode } from 'react';
import styles from './ResultSteps.module.css';

export function ResultSteps({ labels, current, busy, onBack }: {
  labels: readonly string[]; current: number; busy: boolean; onBack: (index: number) => void;
}) {
  const nav = useRef<HTMLElement>(null);
  useEffect(() => {
    const title = nav.current?.parentElement?.querySelector('h2');
    title?.focus({ preventScroll: true });
    title?.scrollIntoView({ block: 'nearest' });
  }, [current]);
  return <nav ref={nav} className={styles.steps} aria-label="Progress">
    {labels.map((label, index) => <button key={label} type="button" disabled={busy || index >= current}
      aria-current={index === current ? 'step' : undefined} onClick={() => onBack(index)}>
      <span>{index < current ? '✓' : index + 1}</span>
      {label === 'Title & description' ? <>
        <b className={styles.long}>{label}</b><b className={styles.short}>Details</b>
      </> : label}
    </button>)}
  </nav>;
}

export function ResultPreview({ photos, title, children }: {
  photos: string[]; title: string; children: ReactNode;
}) {
  const [position, setPosition] = useState(0);
  const index = Math.min(position, photos.length - 1);
  return <section className={styles.review}>
    {photos.length > 0 && <div className={styles.image}>
      <img src={photos[index]} alt={title + ' — photo ' + (index + 1)} />
      {photos.length > 1 && <>
        <button type="button" aria-label="Previous photo" onClick={() => setPosition((index + photos.length - 1) % photos.length)}>‹</button>
        <button type="button" aria-label="Next photo" onClick={() => setPosition((index + 1) % photos.length)}>›</button>
        <span aria-live="polite">{index + 1} / {photos.length}</span>
      </>}
    </div>}
    <div className={styles.copy}><h3>{title}</h3>{children}</div>
  </section>;
}

export function usePhotoPreviews(files: File[]) {
  const [urls, setUrls] = useState<string[]>([]);
  useEffect(() => {
    const next = files.map(file => URL.createObjectURL(file));
    setUrls(next);
    return () => next.forEach(url => URL.revokeObjectURL(url));
  }, [files]);
  return urls;
}

export function RegisterPhotos({ files, previews, change, skip }: {
  files: File[]; previews: string[]; change: (files: File[]) => void; skip: () => void;
}) {
  const [error, setError] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const dragging = useRef<number | null>(null);
  function add(list: FileList | null) {
    const selected = Array.from(list ?? []);
    if (!selected.length) return;
    if (files.length + selected.length > 4) return setError('Choose up to 4 photos.');
    if (selected.some(file => !['image/jpeg', 'image/png', 'image/webp'].includes(file.type))) {
      return setError('Choose JPG, PNG or WebP photos.');
    }
    setError('');
    change([...files, ...selected]);
  }
  function move(from: number, to: number) {
    const next = [...files];
    next.splice(to, 0, ...next.splice(from, 1));
    change(next);
  }
  return <>
    <div className={styles.toolbar}><strong>Asset photos · {files.length} of 4</strong>
      <button type="button" onClick={skip}>Skip photos</button>
    </div>
    <div className={styles.gallery} onDragOver={event => event.preventDefault()}
      onDrop={event => { event.preventDefault(); add(event.dataTransfer.files); }}>
      {files.map((file, i) => <div key={previews[i] || i} draggable
        onDragStart={event => { dragging.current = i; event.dataTransfer.setData('text/plain', String(i)); }}
        onDragEnd={() => { dragging.current = null; }}
        onDrop={event => {
          if (dragging.current === null) return;
          event.preventDefault();
          event.stopPropagation();
          move(dragging.current, i);
          dragging.current = null;
        }}>
        <img src={previews[i]} alt={file.name} />
        <button type="button" disabled={!i} onClick={() => move(i, 0)}>{i ? 'Set as cover' : '★ Cover photo'}</button>
        <div className={styles.tools}>
          <button type="button" disabled={!i} aria-label="Move photo earlier" onClick={() => move(i, i - 1)}>←</button>
          <button type="button" disabled={i === files.length - 1} aria-label="Move photo later" onClick={() => move(i, i + 1)}>→</button>
          <button type="button" aria-label={'Remove photo ' + (i + 1)} onClick={() => {
            setError(''); change(files.filter((_, index) => index !== i));
          }}>×</button>
        </div>
      </div>)}
      {files.length < 4 && <button data-result-pulse type="button" onClick={() => input.current?.click()}>＋ Add photos</button>}
    </div>
    <input hidden ref={input} aria-label="Upload asset photos" type="file" accept="image/jpeg,image/png,image/webp" multiple
      onChange={event => { add(event.target.files); event.target.value = ''; }} />
    {error && <p role="alert">{error}</p>}
  </>;
}

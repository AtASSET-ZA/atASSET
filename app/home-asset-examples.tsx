import { examples, icons, previews, type ShowcaseAsset } from './home-showcase';
import styles from './home-asset-examples.module.css';

const names = { shed: 'Steel shed', laptop: 'Laptop', drill: 'Cordless drill' };

// Keep the selected shortcut in focus. Both sizes use the same public example
// as the shortcut so, for instance, a repair and its cost stay together.
export function assetPreview(asset: ShowcaseAsset, slug: string) {
  if (asset === 'hilux') return null;
  const { file, width, height, shortcuts } = examples[asset];
  const focus = shortcuts.find(item => previews[item.destination].href === '#' + slug);
  if (!focus) return null;

  const artwork = '/home/showcase/' + file;
  const facts = [focus, ...shortcuts.filter(item => item !== focus)].map(({ title, detail, emphasis }) => ({
    icon: icons[title],
    label: emphasis ? detail : title === 'Asset Value' ? 'Asset value' : title,
    value: emphasis ?? detail,
  }));
  const description = facts.map(({ label, value }) => label + ' ' + value).join('. ');

  return <span className={styles.example} data-asset-example={asset} role="img"
    aria-label={`${names[asset]}. ${description}.`}>
    <span className={styles.record}>
      <span className={styles.heading}>
        <strong>{names[asset]}</strong>
        <span>Demo Business Pty Ltd</span>
        <span>{previews[focus.destination].preview}</span>
      </span>
      <img src={artwork + '.webp'} width={width} height={height} alt="" sizes="55vw"
        srcSet={`${artwork}-800.webp 800w, ${artwork}.webp ${width}w`} />
      {facts.map(({ label, value, icon }) => <span className={styles.fact} key={label}>
        <span>
          <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor"
            strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
            <path d={icon} />
          </svg>
          {label}
        </span>
        <strong>{value}</strong>
      </span>)}
    </span>
  </span>;
}

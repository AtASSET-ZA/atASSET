import { featureHref } from '../lib/public-features';
import { homeFeatures } from '../lib/home-features';
import styles from './home-feature-guides.module.css';

// Render every summary on the server. The links open the existing interactive
// examples, while the native disclosures also work without JavaScript.
export default function HomeFeatureGuides() {
  return (
    <details className={styles.section} data-quick-guide>
      <summary>Quick guide</summary>
      <div className={styles.inner}>
        <h2 id="home-features-title">Asset management features by role</h2>
        <p>Owners decide which records to share and who can update them.</p>
        {homeFeatures.map(({ audience, overview, features }) => (
          <details key={audience} className={styles.group}>
            <summary>
              <strong>{audience}</strong>
              <span>{overview}</span>
            </summary>
            <ul>
              {features.map(({ slug, name, detail }) => (
                <li key={slug} data-guide-step={slug}>
                  <a href={featureHref(slug)}>{name}</a>
                  <p>{detail}</p>
                </li>
              ))}
            </ul>
          </details>
        ))}
      </div>
    </details>
  );
}

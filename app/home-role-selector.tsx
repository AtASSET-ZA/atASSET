import { RoleArtwork } from './home-artwork';
import Link from 'next/link';
import styles from './home-journey.module.css';

const roles = [
  {
    name: 'Asset Owners',
    image: 'asset-owners',
    summary: 'Track asset values, understand ownership costs and stay ahead of maintenance.',
    href: '#owner-asset-register',
  },
  {
    name: 'Dealers & Suppliers',
    image: 'dealers',
    summary: 'Showcase your stock, source parts and support customers beyond the sale.',
    href: '#dealer-shared-assets',
  },
  {
    name: 'Service Providers',
    image: 'providers',
    summary: 'Simplify insurance, finance, accounting and licensing through shared asset information.',
    href: '/pricing?audience=business',
  },
];

export function ChoiceArrow() {
  return (
    <svg data-choice-arrow width="32" height="32" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M2 12h19m-7-7 7 7-7 7" stroke="currentColor" strokeWidth="2.5" fill="none" />
    </svg>
  );
}

export function RoleBranches() {
  return (
    <svg className={styles.roleBranches} viewBox="0 0 1320 104" preserveAspectRatio="none" aria-hidden="true">
      <circle cx="660" cy="10" r="8" />
      <path className={styles.armMiddle} pathLength="1" d="M660 10V104"/>
      <path className={styles.armLeft} pathLength="1" d="M660 52H246Q220 52 220 78V104"/>
      <path className={styles.armRight} pathLength="1" d="M660 52H1074Q1100 52 1100 78V104"/>
      {[220, 660, 1100].map(x => <circle key={x} cx={x} cy="104" r="8" />)}
    </svg>
  );
}

export default function HomeRoleSelector() {
  return (
    <section id="choose-role" className={styles.explore} aria-labelledby="choose-role-title">
      <h1 id="choose-role-title">Explore atASSET</h1>
      <p>How would you like to use atASSET?</p>
      <RoleBranches />
      <div className={styles.roleGrid}>
        {roles.map(({ name, image, summary, href }) => {
          const content = (
            <>
              <RoleArtwork image={image}/>
              <h2>{name}</h2>
              <p>{summary}</p>
              <ChoiceArrow />
            </>
          );
          return href.startsWith('#')
            ? <a key={name} href={href} className={styles.role} aria-label={name}>{content}</a>
            : <Link key={name} href={href} className={styles.role} aria-label={name}>{content}</Link>;
        })}
      </div>
    </section>
  );
}

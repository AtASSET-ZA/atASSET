import { RoleArtwork } from './home-artwork';
import Image from 'next/image';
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
    href: '#service-providers',
  },
];

// Services with no dedicated tour still lead to the business plans.
const servicePricing = '/pricing?audience=business';
const specialities = [
  {
    name: 'Accounting',
    image: 'service-accounting',
    summary: 'Keep client asset registers accurate and simplify year-end reporting.',
    href: servicePricing,
  },
  {
    name: 'Licensing',
    image: 'service-licensing',
    summary: 'Track licence expiry dates and manage renewals for your clients.',
    href: '#licensing-shared-assets',
  },
  {
    name: 'Finance',
    image: 'service-finance',
    summary: 'Connect finance agreements to assets and track outstanding balances.',
    href: '#finance-shared-assets',
  },
  {
    name: 'Insurance',
    image: 'service-insurance',
    summary: 'Compare insured values with replacement costs and identify potential cover gaps.',
    href: '#insurance-shared-assets',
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

function ServiceBranches() {
  return (
    <svg className={styles.roleBranches} viewBox="0 0 1560 104" preserveAspectRatio="none" aria-hidden="true">
      <circle cx="780" cy="10" r="8" />
      <path pathLength="1" d="M780 10V52"/>
      <path className={styles.armLeft} pathLength="1" d="M780 52H221Q195 52 195 78V104"/>
      <path className={styles.armMiddle} pathLength="1" d="M780 52H585V104"/>
      <path className={styles.armRight} pathLength="1" d="M780 52H975V104"/>
      <path className={styles.armLast} pathLength="1" d="M780 52H1339Q1365 52 1365 78V104"/>
      {[195, 585, 975, 1365].map(x => <circle key={x} cx={x} cy="104" r="8" />)}
    </svg>
  );
}

export default function HomeRoleSelector({ services = false }: { services?: boolean }) {
  const id = services ? 'service-providers' : 'choose-role';
  const choices = services ? specialities : roles;
  return (
    <section id={id} className={styles.explore} data-services={services || undefined} aria-labelledby={id + '-title'}>
      <h1 id={id + '-title'}>{services ? 'Service Providers' : 'Explore atASSET'}</h1>
      <p>{services ? 'Which service do you provide?' : 'How would you like to use atASSET?'}</p>
      {services ? <ServiceBranches /> : <RoleBranches />}
      <div className={styles.roleGrid}>
        {choices.map(({ name, image, summary, href }) => {
          const content = (
            <>
              {services ? <Image className={styles.serviceImage} src={'/home/' + image + '.webp'} width={512} height={512} alt="" /> : <RoleArtwork image={image}/>}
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

import { RoleArtwork } from './home-artwork';
import Image from 'next/image';
import styles from './home-journey.module.css';

const roles = [
  {
    name: 'Asset Owners',
    image: 'asset-owners',
    summary: 'See what each asset costs and decide when to repair or replace it.',
    href: '#owner-asset-register',
  },
  {
    name: 'Dealers & Suppliers',
    image: 'dealers',
    summary: 'Use shared asset details to quote for parts, plan services and discuss trade-ins.',
    href: '#dealer-shared-assets',
  },
  {
    name: 'Service Providers',
    image: 'providers',
    summary: 'Use records your clients share for insurance, finance, licensing and accounting.',
    href: '#service-providers',
  },
];

const specialities = [
  {
    name: 'Accounting',
    image: 'service-accounting',
    summary: 'Review purchases, depreciation and book values at year-end.',
    href: '#accounting-shared-assets',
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
    summary: 'Review finance agreements and balances on shared assets.',
    href: '#finance-shared-assets',
  },
  {
    name: 'Insurance',
    image: 'service-insurance',
    summary: 'Compare cover with replacement costs and review claims.',
    href: '#insurance-shared-assets',
  },
];

export function RoleBranches({ count = 3 }: { count?: 2 | 3 }) {
  return (
    <svg className={styles.roleBranches} viewBox="0 0 1320 104" preserveAspectRatio="none" aria-hidden="true">
      <circle cx="660" cy="10" r="8" />
      <path className={count === 3 ? styles.armMiddle : undefined} pathLength="1" d={count === 2 ? "M660 10V52" : "M660 10V104"}/>
      <path className={styles.armLeft} pathLength="1" d={count === 2 ? "M660 52H356Q330 52 330 78V104" : "M660 52H246Q220 52 220 78V104"}/>
      <path className={count === 2 ? styles.armMiddle : styles.armRight} pathLength="1" d={count === 2 ? "M660 52H964Q990 52 990 78V104" : "M660 52H1074Q1100 52 1100 78V104"}/>
      {(count === 2 ? [330, 990] : [220, 660, 1100]).map(x => <circle key={x} cx={x} cy="104" r="8" />)}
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

export default function HomeRoleSelector({ services = false, children }: { services?: boolean; children: React.ReactNode }) {
  const id = services ? 'service-providers' : 'choose-role';
  const choices = services ? specialities : roles;
  return (
    <section id={id} className={styles.explore} data-services={services || undefined}
      data-compact-phone-actions={!services || undefined} aria-labelledby={id + '-title'}>
      <h1 id={id + '-title'}>{services ? 'Service Providers' : 'Explore atASSET'}</h1>
      <p>{services ? 'Which service do you provide?' : 'How would you like to use atASSET?'}</p>
      {services ? <ServiceBranches /> : <RoleBranches />}
      <div className={styles.roleGrid}>
        {choices.map(({ name, image, summary, href }) => (
          <a key={name} href={href} className={styles.role} aria-label={name}>
            {services ? <Image className={styles.serviceImage} src={'/home/' + image + '.webp'} width={512} height={512} alt="" /> : <RoleArtwork image={image}/>}
            <h2>{name}</h2>
            <p>{summary}</p>
          </a>
        ))}
      </div>
      <div className={styles.resources} data-role-resources>
        {children}
        <a href={services ? '/pricing?from=services' : '/pricing?from=explore'}>View subscriptions</a>
      </div>
    </section>
  );
}

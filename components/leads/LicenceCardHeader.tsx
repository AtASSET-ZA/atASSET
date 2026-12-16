import type {ReactNode} from 'react';
import {licenceCardNotice, licenceDisplayDate} from '../../lib/licence-summary';
import {licenceCanRenew, licenceLabels, licenceShowsRegistration, parseLicenceStatus} from '../../lib/licence-share-readiness';
import {savedDetail} from '../../lib/asset-display-details';
import AssetDetailIcon from '../asset-register/AssetDetailIcon';
import folded from '../asset-register/FoldedCard.module.css';
import owner from '../../app/asset-register/page.module.css';
import card from '../asset-register/SharedAssetCards.module.css';
import styles from './LicenceCardHeader.module.css';

export default function LicenceCardHeader({expanded, title, facts, actions, showStatus=true}: {
  showStatus?:boolean;
  expanded: boolean;
  title: string;
  facts: [string, string | number][];
  actions: ReactNode;
}) {
  const {Status, Registration, Expiry} = Object.fromEntries(facts);
  const status = parseLicenceStatus(Status) ?? 'unknown';
  const registration = (!showStatus || licenceShowsRegistration(status)) && savedDetail(Registration);
  const notice = licenceCardNotice(status, Expiry);
  const displayStatus = notice?.tone === 'danger' ? 'expired' : status;
  const expiry = licenceDisplayDate(Expiry);
  return <header className={card.accountingHeader}>
    <div className={card.accountingOverview}>
      <div className={owner.assetTitleBlock}>
        <h2>{title}</h2>
        <div className={card.accountingIdentity}>
          {showStatus && <span className={styles.status} data-status={displayStatus}>
            {status === 'unknown' ? 'Licence status not recorded' : licenceLabels[displayStatus]}
          </span>}
          {registration && <span className={styles.registration}>{!expanded && <AssetDetailIcon kind="registration"/>}Registration <b>{registration}</b></span>}
        </div>
      </div>
      {(showStatus && licenceCanRenew(status) && <div className={styles.expiry} data-folded={!expanded || undefined}>
        <AssetDetailIcon kind="year"/>
        <div>
          {expiry === 'Not available' ? <strong>Not recorded</strong> : <time dateTime={String(Expiry)}>{expiry}</time>}
          <span>Disc expiry</span>
        </div>
      </div>)}
    </div>
    <div className={expanded ? card.financeActions : folded.footer}>
      {showStatus && !expanded && notice && <div className={folded.info}>
        <span className={folded.notice} data-tone={notice.tone}>
          <AssetDetailIcon kind={notice.tone === 'success' ? 'status' : notice.tone === 'danger' ? 'alert' : 'clock'}/>
          {notice.label}
        </span>
      </div>}
      {actions}
    </div>
  </header>;
}

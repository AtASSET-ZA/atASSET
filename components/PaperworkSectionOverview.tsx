'use client';

import WholeRowGrid from './WholeRowGrid';
import {paperworkProgress} from '../lib/paperwork-progress';
import {createPortal} from './WebsitePortal';
import {PaperworkHeaderContext} from './asset-register/paperworkCardLayout';
import {useContext, useLayoutEffect, useRef} from 'react';
import AssetDetailIcon from './asset-register/AssetDetailIcon';
import AssetOptionIcon from './asset-register/AssetOptionIcon';
import AssetUpdateSectionIcon from './asset-register/AssetUpdateSectionIcon';
import actionStyles from './asset-register/RegisterActionButton.module.css';
import cards from '../app/my-invoices/cost-categories.module.css';
import ui from './AssetPaperworkFields.module.css';

export type SectionSummary = {review?:string; field?:string; state:'ready'|'partial'|'complete'|'deferred'|'optional'; caption:string};
export type SectionTile<T extends string> = SectionSummary & {title:T; icon:string};

const paperworkIcons = {Finance:'finance', Insurance:'insurance', Licence:'license', Accounting:'accounting'} as const;

export default function PaperworkSectionOverview<T extends string>({kind, tiles, busy, onOpen, lastSection}: {
  kind:'Finance'|'Insurance'|'Accounting'|'Licence'|'Claim'; tiles:SectionTile<T>[]; busy:boolean; onOpen:(topic:T)=>void; lastSection?:string;
}) {
  const headerHost = useContext(PaperworkHeaderContext);
  const returningButton = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    returningButton.current?.focus({preventScroll:true});
    returningButton.current?.scrollIntoView({block:'nearest'});
  }, []);
  const prefix = kind.toLowerCase();
  const {pending:needsDetail,waiting,next} = paperworkProgress(tiles);
  const deferredText = waiting.length+' '+(waiting.length===1 ? 'section' : 'sections')+' to confirm';
  const stateLabels = {complete:'Complete',partial:'Needs detail',deferred:'To confirm',optional:'Optional',ready:''};
  const guidance = (headerHost || kind!=='Licence' || next) ? <p className={ui.guidance} aria-live="polite">
      {next?.review ? <button type="button" disabled={busy} onClick={()=>onOpen(next.title)}>Needs review · {next.review}</button> : next && needsDetail.length ? <>{needsDetail.length===1 ? 'One section to finish' : needsDetail.length+' sections to finish'} · <button type="button" disabled={busy} onClick={()=>onOpen(next.title)}>{next.caption}</button>{waiting.length>0 && ' · '+deferredText}</>
        : next ? <>{deferredText} · <button type="button" disabled={busy} onClick={()=>onOpen(next.title)}>{next.caption}</button></> : (kind==='Insurance'||kind==='Claim') && tiles.some(tile=>tile.state==='optional') ? 'Required details recorded.' : 'All applicable details recorded.'}
  </p> : null;
  return <div className={ui.financeOverview} {...{['data-'+prefix+'-overview']:true}}>
    {headerHost ? createPortal(guidance,headerHost) : guidance}
    <WholeRowGrid data-fit-grid={kind==='Claim'||kind==='Insurance'?'':undefined} className={ui.financeTiles}>
      {tiles.map(({title:topic, state, caption:detail, icon, review}, index) => {
        const caption=review || detail;
        const primary = kind!=='Claim' && index === 0;
        const stateLabel = review ? 'Needs review' : stateLabels[state];
        return <button type="button" aria-haspopup={primary ? 'dialog' : undefined} key={topic} ref={topic === lastSection ? returningButton : undefined} {...{['data-'+prefix+'-section']:topic}}
          className={`${cards.card} ${ui.paperworkCard}`} data-next={topic===next?.title || undefined} data-state={review ? 'review' : state} data-guidance={topic===next?.title && !busy ? review ? 'review' : 'pending' : undefined} title={[stateLabel,caption].filter(Boolean).join(' · ')} disabled={busy}
          aria-label={[topic, topic===next?.title && 'Next', stateLabel, caption].filter(Boolean).join(' — ')} onClick={()=>onOpen(topic)}>
          <span className={cards.icon} aria-hidden="true">{primary ? <AssetUpdateSectionIcon section={paperworkIcons[kind]}/> :
            (topic === 'Payment terms' || topic === 'Repayments') ? <AssetDetailIcon kind="year"/> : topic === 'Documents' ? <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round"><path d="M5 3h9l5 5v13H5zM14 3v6h5"/></svg> :
            <AssetOptionIcon value={icon}/>}
          </span>
          <span className={cards.copy}><strong>{topic}</strong><small title={state==='optional' ? 'Optional · '+caption : caption} className={actionStyles.caption}>{state==='optional' ? 'Optional · ' : ''}{caption}</small></span>
          {review ? <b className={ui.nextLabel}>Review</b> : topic===next?.title ? <b className={ui.nextLabel}>Next</b> : state === 'complete' ? <AssetOptionIcon value="yes" className={ui.completeIcon}/> :
            state === 'deferred' ? <AssetOptionIcon value="unknown"/> : state === 'partial' ? <AssetOptionIcon value="clock"/> : null}
        </button>;
      })}
    </WholeRowGrid>
  </div>;
}

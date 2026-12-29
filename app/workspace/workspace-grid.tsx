'use client';

import Link from 'next/link';
import { useState } from 'react';
import ShareDisclosureDialog from '../../components/asset-register/ShareDisclosureDialog';
import ContourCardSurface from '../../components/ContourCardSurface';
import PageHelp from '../../components/PageHelp';
import type { PageHelpTopic } from '../../lib/page-help';
import { visibleWorkspaceCards, type WorkspaceCard, type WorkspaceRole } from '../../lib/workspace-navigation';
import { useWorkspaceVisibility } from '../../lib/use-workspace-visibility';
import { cardTopic } from './card-help';
import styles from './workspace.module.css';

export function WorkspaceTile({ label, href, topic, screenshot, description, detail, locked = false }: {
  label: string;
  href: string;
  topic: PageHelpTopic;
  screenshot?: string;
  description?: string;
  detail?: string;
  locked?: boolean;
}) {
  const [hovered,setHovered] = useState(false);
  const [focused,setFocused] = useState(false);
  const [requested,setRequested] = useState(false);
  const [loaded,setLoaded] = useState<string>();
  return <article className={styles.card} data-hovered={hovered || undefined} onPointerEnter={event => {
    if (event.pointerType === 'touch') return;
    if (screenshot) setRequested(true);
    setHovered(true);
  }}
    onPointerLeave={() => setHovered(false)}>
    <ContourCardSurface />
    {screenshot && requested && <span data-contour-preview className={styles.preview} aria-hidden="true"
      data-visible={loaded === screenshot && (hovered || focused)}>
      <img key={screenshot} alt="" src={'/workspace/screenshots/'+screenshot} onLoad={()=>setLoaded(screenshot)}/>
    </span>}
    <Link onFocus={event => {
      if (screenshot && event.currentTarget.matches(':focus-visible')) { setRequested(true); setFocused(true); }
    }}
      onBlur={()=>setFocused(false)} className={styles.cardLink} href={locked ? '/account' : href} prefetch={false}
      aria-label={locked ? label + ' — view account options' : detail ? `${label}, ${detail}` : label}>
      <strong>{label}</strong>
      {description && <span>{description}</span>}
      {detail && <span>{detail}</span>}
      {locked && <span title="Included with Paid Business" aria-hidden="true" className={styles.plan}><svg aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.7"><rect x="4" y="8" width="12" height="9" rx="2"/><path d="M7 8V6a3 3 0 0 1 6 0v2"/></svg></span>}
    </Link>
    <div className={styles.help}><PageHelp topic={topic}/></div>
  </article>;
}

export default function WorkspaceGrid({cards, role, subtype, userId, freeBusiness, screenshots = {}}: {
  screenshots?:Record<string,string>; cards: WorkspaceCard[]; subtype?: string | null; role: WorkspaceRole; userId: string; freeBusiness: boolean;
}) {
  const { hidden, save, restore } = useWorkspaceVisibility(userId, role, cards, subtype);
  const [editing, setEditing] = useState(false);
  const [showInfo, setShowInfo] = useState(false);
  const visible = visibleWorkspaceCards(cards, hidden);
  const available = visible.filter(card => !card.locked);
  const paid = visible.filter(card => card.locked);
  return <>
    <header className={styles.heading}>
      {role === 'middleman' ? <h1>Workspace</h1> : (
        <div className={styles.intro}>
          <h1>Choose a workspace</h1>
          <p>{role === 'owner'
            ? 'Manage your assets, track costs and plan maintenance.'
            : 'View shared assets and manage your registers.'}</p>
        </div>
      )}
      <button type="button" className={styles.setting} aria-label="Customise workspace" aria-haspopup="dialog" onClick={() => { setShowInfo(false); setEditing(true); }}>
        <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M2 5h10m6 0h4M2 12h4m6 0h10M2 19h11m6 0h3M18 5a3 3 0 1 1-6 0 3 3 0 0 1 6 0Zm-6 7a3 3 0 1 1-6 0 3 3 0 0 1 6 0Zm7 7a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z"/>
        </svg>
        Customise
      </button>
    </header>
    {editing && <ShareDisclosureDialog className={styles.customiseDialog} title="Customise workspace" titleId="workspace-card-options" descriptionId="workspace-options-description"
      subheader={<div className={styles.subheader}>
        <p id="workspace-options-description">Choose which pages appear in your workspace.</p>
      </div>}
      headerAction={
        <button type="button" className={styles.infoButton} aria-label="About workspace access"
          aria-expanded={showInfo} aria-controls="workspace-access-info" onClick={() => setShowInfo(value => !value)}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
            <circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-9v.1"/>
          </svg>
        </button>
      }
      closeLabel="Close workspace settings" onClose={() => setEditing(false)}>
      <p id="workspace-access-info" className={styles.accessInfo} hidden={!showInfo}>
        Choose the pages you use most. Hidden pages also disappear from Manage, except Account. You can show them again at any time.
        Select Restore defaults to return to your original layout. Sign out stays available.
      </p>
      <fieldset className={styles.fields} aria-label="Workspace pages">
      <div className={styles.options} data-role={role}>{cards.map(card => <label key={card.key}>
        <span>{card.label}</span><input type="checkbox" checked={!hidden.includes(card.key)} onChange={event => save(event.target.checked ? hidden.filter(key => key !== card.key) : [...hidden, card.key])}/>
      </label>)}</div>
      </fieldset>
      <footer className={styles.editorActions}>
        <button type="button" className={styles.setting} onClick={restore}>Restore defaults</button>
        <button type="button" className={styles.done} onClick={event => event.currentTarget.closest('dialog')?.close()}>Done</button>
      </footer>
    </ShareDisclosureDialog>}
    {visible.length > 0 && <nav className={styles.grid} aria-label="Workspace pages">
      {[...available, ...paid].map(card => <WorkspaceTile key={card.key} label={card.label} href={card.href} locked={card.locked} screenshot={screenshots[card.key]} topic={cardTopic(card.key, role, card.href, freeBusiness)}/>)}
    </nav>}
    {visible.length === 0 && <p>Choose cards in Customise workspace to show them here.</p>}
  </>;
}

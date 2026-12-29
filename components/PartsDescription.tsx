'use client';

import { useId, useState } from 'react';
import styles from '../app/dealer/parts/parts.module.css';

type Detail = { id: string; label: string; value: string; private?: boolean };

/** Only render detail fields the server has authorised for this viewer. */
export default function PartsDescription({ description, details }: { description?: string; details: Detail[] }) {
  const [expanded, setExpanded] = useState(false);
  const id = useId();
  const visible = details.filter(detail => detail.value?.trim());
  const condition = visible.find(field => field.id === 'condition' || field.label.toLowerCase() === 'condition');
  const extra = visible.filter(field => field !== condition);
  const note = extra.find(field => !field.private && field.label.trim().toLowerCase() === 'notes');
  const fields = extra.filter(field => field !== note);
  const detailRow = (field: Detail) => (
    <div key={field.id} className={styles.partDetailRow}>
      <dt>{field === condition ? 'Condition' : field.label}{field.private ? ' (private)' : ''}:</dt>
      <dd>{field.value}</dd>
    </div>
  );
  return <>
    <strong className={styles.partName}>{description || '—'}</strong>
    {!!visible.length && <div className={styles.partSummary}>
      {condition && <dl className={styles.partCondition}>{detailRow(condition)}</dl>}
      {!!extra.length && <button type="button" aria-expanded={expanded} aria-controls={id}
        onClick={() => setExpanded(!expanded)} className={styles.moreDetails}>
        <span aria-hidden="true">{expanded ? '−' : '+'}</span>Details
      </button>}
    </div>}
    {!!extra.length && <div id={id} className={styles.partExtraDetails} hidden={!expanded}>
      {note && <div className={styles.partNote}>{note.value}</div>}
      {!!fields.length && <dl className={styles.partFields}>{fields.map(detailRow)}</dl>}
    </div>}
  </>;
}

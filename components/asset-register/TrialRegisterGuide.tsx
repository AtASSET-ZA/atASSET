'use client';

import Link from 'next/link';
import { Cubes } from '../../app/pricing/owner-package-cards';
import type { AssetSheetEntry } from './AssetSheetDialog';
import styles from './TrialRegisterGuide.module.css';

export default function TrialRegisterGuide({ onAdd, endsAt }: {
  onAdd: (entry: Exclude<AssetSheetEntry, 'choose'>) => void;
  endsAt: string;
}) {
  const end = new Date(endsAt).toLocaleDateString('en-ZA', {
    day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Africa/Johannesburg',
  });
  return (
    <section className={styles.guide} aria-labelledby="trial-register-title">
      <Cubes index={0} />
      <p className={styles.trial}>Free trial active until <time dateTime={endsAt}>{end}</time></p>
      <h1 id="trial-register-title">Asset Register</h1>
      <p>Add your first asset or upload a list. You can fill in missing details later.</p>
      <div className={styles.actions}>
        <button type="button" onClick={() => onAdd('one')}>Add an asset</button>
        <button type="button" onClick={() => onAdd('file')}>Upload a list</button>
      </div>
      <div className={styles.links}>
        <button type="button" onClick={() => onAdd('edit')}>Type or paste a list</button>
        <Link href="/contact-us">Need help uploading?</Link>
      </div>
    </section>
  );
}

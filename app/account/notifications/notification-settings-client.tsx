'use client';
import MaintenancePhone from '../../../components/MaintenancePhone';
import { useCallback, useEffect, useState } from 'react';
import { DEFAULT_PUSH_PREFERENCES, PUSH_CATEGORIES, type PushCategory, type AccountPushPreferences } from '../../../lib/push-policy';
import NotificationIcon from './NotificationIcon';
import accountStyles from '../page.module.css';
import styles from './page.module.css';
// Read across each pair so asset reminders stay together in the left column.
const alertOrder: PushCategory[] = ['maintenance', 'enquiries', 'licensing', 'approvals', 'costs', 'listings', 'assignments'];

export default function DesktopNotificationSettings({ onClose, onSaved, onBusyChange }: { onClose: () => void; onSaved: () => void; onBusyChange: (busy: boolean) => void }) {
  const [settings,setSettings] = useState<AccountPushPreferences>({enabled:true,preferences:DEFAULT_PUSH_PREFERENCES});
  const [categories,setCategories] = useState<PushCategory[]>([]);
  const [loading,setLoading] = useState(true);
  const [saving,setSaving] = useState(false);
  const [error,setError] = useState('');
  const load = useCallback(async()=>{
    setLoading(true);setError('');
    try {
      const response = await fetch('/api/account/notifications',{credentials:'include',cache:'no-store'});
      const data = await response.json();
      if (!response.ok || !data.ok) throw new Error(data.error || 'Could not load notification settings.');
      setSettings({enabled:data.enabled,preferences:data.preferences});setCategories([...data.categories].sort((a,b) => alertOrder.indexOf(a) - alertOrder.indexOf(b)));
    } catch(e) {setError((e as Error).message);} finally {setLoading(false);}
  },[]);
  useEffect(()=>{void load();},[load]);
  async function save() {
    if (saving || loading || !categories.length) return;
    setSaving(true);onBusyChange(true);setError('');
    try {
      const response = await fetch('/api/account/notifications',{method:'POST',credentials:'include',headers:{'Content-Type':'application/json'},body:JSON.stringify(settings)});
      const data = await response.json();
      if (!response.ok || !data.ok) throw new Error(data.error || 'Could not save notification settings.');
      onBusyChange(false);onSaved();
    } catch(e) {setError((e as Error).message);} finally {setSaving(false);onBusyChange(false);}
  }
  return (
    <form className={`${accountStyles.compactEditForm} ${styles.form}`} aria-busy={loading || saving}
      onSubmit={event => { event.preventDefault(); void save(); }}>
      <div className={styles.alertOptions}>
        {loading ? <p role="status">Loading notifications…</p> : categories.length ? (
          <>
            <button className={styles.master} type="button" role="switch" aria-checked={settings.enabled}
              aria-label="Phone notifications" aria-describedby="phone-alert-scope" disabled={saving}
              onClick={() => setSettings(current => ({ ...current, enabled: !current.enabled }))}>
              <NotificationIcon name="phone" />
              <span>Phone notifications<small id="phone-alert-scope">Applies to all devices signed in to this account.</small></span>
              <span className={styles.switchTrack} aria-hidden="true" />
            </button>
            <MaintenancePhone />
            <h3 className={styles.alertHeading} id="alert-types">Alert types</h3>
            <div className={styles.alertGrid} role="group" aria-labelledby="alert-types">
              {categories.map(category => (
                <button key={category} className={styles.alertRow} type="button" role="switch"
                  aria-checked={settings.preferences[category]} disabled={saving || !settings.enabled}
                  onClick={() => setSettings(current => ({
                    ...current,
                    preferences: { ...current.preferences, [category]: !current.preferences[category] },
                  }))}>
                  <NotificationIcon name={category} />
                  <span>{category === 'licensing' ? 'Licence renewals' : PUSH_CATEGORIES[category]}</span>
                  <span className={styles.switchTrack} aria-hidden="true" />
                </button>
              ))}
            </div>
          </>
        ) : null}
        {error && (
          <div role="alert">
            <p>{error}</p>
            {!categories.length && <button className={styles.retry} type="button" disabled={saving || loading} onClick={() => void load()}>Try again</button>}
          </div>
        )}
      </div>
      <div className={accountStyles.marketplaceActions}>
        <button type="button" className={accountStyles.ghostButton} disabled={saving} onClick={onClose}>Cancel</button>
        <button type="submit" className={accountStyles.primaryButton} disabled={loading || saving || !categories.length}>
          {saving ? 'Saving…' : 'Save changes'}
        </button>
      </div>
    </form>
  );
}

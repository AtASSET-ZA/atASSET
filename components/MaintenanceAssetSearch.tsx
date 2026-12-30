'use client';

import { useEffect, useMemo, useRef, useState, type MutableRefObject } from 'react';
import type { DealerMaintenanceTrackedAsset } from '../lib/dealer-maintenance-tracker';
import {
  maintenanceSearchRows, maintenanceSources, searchMaintenanceAssets,
  type MaintenanceAssetOption, type MaintenanceSource,
} from '../lib/maintenance-client-picker';
import SingleAssetPicker from './SingleAssetPicker';
import styles from './MaintenanceAssetSearch.module.css';

export type MaintenanceSearchState = { source: MaintenanceSource | 'all'; query: string };

type Props = {
  state: MutableRefObject<MaintenanceSearchState | null>;
  onChoose: (asset: DealerMaintenanceTrackedAsset) => void;
  onClose: () => void;
};

const choicesUrl = '/api/dealer/maintenance/choices?source=';

export default function MaintenanceAssetSearch({ state, onChoose, onClose }: Props) {
  const [filters, setFilters] = useState<MaintenanceSearchState>(() => state.current ?? {source: 'all', query: ''});
  const [choices, setChoices] = useState<MaintenanceAssetOption[]>([]);
  const [attempt, setAttempt] = useState(0);
  const [loading, setLoading] = useState(true);
  const [opening, setOpening] = useState(false);
  const [error, setError] = useState('');
  const pending = useRef<AbortController | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    const {signal} = controller;
    setLoading(true);
    setError('');
    setChoices([]);
    async function load() {
      try {
        const response = await fetch(choicesUrl + 'all', {signal, cache: 'no-store'});
        if (!response.ok) throw Error();
        const data = await response.json();
        if (!Array.isArray(data.choices)) throw Error();
        if (!signal.aborted) setChoices(data.choices);
      } catch {
        if (!signal.aborted) setError('Could not load maintenance assets.');
      } finally {
        if (!signal.aborted) setLoading(false);
      }
    }
    void load();
    return () => {
      controller.abort();
      pending.current?.abort();
    };
  }, [attempt]);

  const rows = useMemo(() => maintenanceSearchRows(choices), [choices]);
  const visible = useMemo(() => searchMaintenanceAssets(rows, filters.source, filters.query), [rows, filters]);
  const sources = useMemo(() => new Set(rows.map(row => row.source)), [rows]);

  async function open(row: typeof rows[number]) {
    if (pending.current) return;
    const controller = new AbortController();
    pending.current = controller;
    setOpening(true);
    setError('');
    try {
      const response = await fetch(choicesUrl + row.source, {
        signal: controller.signal, method: 'POST', headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({assetId: row.assetId, clientId: row.clientId}),
      });
      if (!response.ok) throw Error();
      const {asset} = await response.json() as {asset: DealerMaintenanceTrackedAsset};
      if (controller.signal.aborted) return;
      if (asset.assetId !== row.assetId || asset.ownerUserId !== row.ownerUserId ||
          (!asset.permissions.canAddMaintenance && !asset.permissions.canCreateMaintenanceSchedules)) throw Error();
      state.current = filters;
      onChoose(asset);
    } catch {
      if (!controller.signal.aborted) {
        setChoices([]);
        setError('Could not open this asset. Refresh to check access.');
      }
    } finally {
      pending.current = null;
      if (!controller.signal.aborted) setOpening(false);
    }
  }

  return <SingleAssetPicker key={filters.source} assets={visible} heading="Choose asset for maintenance"
    subtitle="Search by asset, customer, registration or serial number." pageSize={50}
    loading={loading} busy={opening} onNext={open} onClose={() => {pending.current?.abort(); onClose();}}
    error={error && <>{error} <button type="button" className={styles.retry} onClick={() => setAttempt(a => a + 1)}>Refresh</button></>}
    searchControls={{
      value: filters.query, placeholder: 'Search assets or customers…',
      onChange: query => setFilters({...filters, query}),
      onClear: () => setFilters({source:'all', query:''}),
      filter: (sources.size > 1 || filters.source !== 'all') && (
        <select className={styles.source} aria-label="Asset source" value={filters.source} disabled={opening}
          onChange={e => setFilters({...filters, source: e.target.value as MaintenanceSearchState['source']})}>
          <option value="all">All sources</option>
          {(Object.keys(maintenanceSources) as MaintenanceSource[]).map(source =>
            (sources.has(source) || filters.source === source) &&
            <option key={source} value={source}>{maintenanceSources[source]}</option>)}
        </select>
      ),
    }} />;
}

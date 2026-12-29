import type { AdvertDetails, AdvertEstimate } from '../lib/advert-creator';
import type { AdTemplateId } from '../lib/ad-studio';

export type Seller = Pick<AdvertDetails,'businessName'|'contactName'|'phone'|'email'>;
export type AdvertPreferences = {
  sellers: Seller[];
  brandId: string;
  template: AdTemplateId;
  custom: boolean;
  vatLabel: AdvertDetails['vatLabel'];
  province: string;
  area: string;
};
export type AdvertDraft = {
  details: AdvertDetails;
  photos: (string | Blob)[];
  province: string;
  area: string;
  source: 'manual' | 'asset' | 'estimate';
  sourceId: string;
  publicationId: string;
  estimate: AdvertEstimate | null;
  showRating: boolean;
  step: number;
  furthest: number;
  brandId: string;
  template: AdTemplateId;
  custom: boolean;
  updated: number;
};

export type AdvertWorkspace = { draft?: AdvertDraft; preferences?: AdvertPreferences };

// Structured cloning keeps the original files local without base64 or staging uploads.
export async function advertWorkspace(key: string, value?: AdvertWorkspace): Promise<AdvertWorkspace> {
  const db = await new Promise<IDBDatabase>((resolve,reject) => {
    const open = indexedDB.open('atasset-advert-studio', 1);
    open.onupgradeneeded = () => open.result.createObjectStore('workspace');
    open.onsuccess = () => resolve(open.result);
    open.onerror = () => reject(open.error);
    open.onblocked = () => reject(new Error('Draft storage blocked'));
  });
  try {
    return await new Promise<AdvertWorkspace>((resolve,reject) => {
      const tx = db.transaction('workspace', value ? 'readwrite' : 'readonly');
      const store = tx.objectStore('workspace');
      const request = value ? store.put(value,key) : store.get(key);
      tx.oncomplete = () => resolve(value ?? request.result ?? {});
      tx.onabort = () => reject(tx.error);
    });
  } finally { db.close(); }
}

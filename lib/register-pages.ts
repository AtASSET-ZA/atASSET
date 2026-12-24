// Sizes are fixed on the server. The UI must never expose one transport page
// as a complete register (totals, exports and duplicate checks use all rows).
export const REGISTER_BATCH = 1000;
export type RegisterPage = { offset: number; total: number; revision: string };

type Batch<T> = { ok: boolean; items?: T[]; page?: RegisterPage; error?: string };
class RegisterChanged extends Error {}

export async function loadRegisterPages<T extends {id: string}, R extends Batch<T>>(
  fetchPage: (offset: number) => Promise<R>,
  current: () => boolean,
): Promise<R> {
  async function load() {
    const first = await fetchPage(0);
    if (!first.ok || !first.page) return first;
    const {total, revision} = first.page;
    if (!Number.isSafeInteger(total) || total < 1 || !revision) throw new RegisterChanged();
    const items: T[] = [];
    const seen = new Set<string>();
    const append = (batch: R) => {
      if (batch.page?.offset !== items.length || batch.page.total !== total ||
          batch.page.revision !== revision || batch.items?.length !== Math.min(REGISTER_BATCH, total - items.length)) {
        throw new RegisterChanged();
      }
      for (const row of batch.items) {
        if (!row.id || seen.has(row.id)) throw new RegisterChanged();
        seen.add(row.id);
        items.push(row);
      }
    };
    append(first);
    // Bound outstanding requests even for very large fleets.
    while (items.length < total) {
      if (!current()) throw new Error('Register request superseded.');
      const offsets = [items.length, items.length + REGISTER_BATCH].filter(offset => offset < total);
      const batches = await Promise.all(offsets.map(fetchPage));
      for (const batch of batches) {
        if (!batch.ok) throw new Error(batch.error || 'Could not load the complete register.');
        append(batch);
      }
    }
    return {...first, items};
  }
  for (let attempt = 0; ; attempt++) {
    try { return await load(); }
    catch (error) {
      if (!(error instanceof RegisterChanged)) throw error;
      if (attempt || !current()) throw new Error('The register changed while loading. Please refresh.');
    }
  }
}

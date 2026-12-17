import {getDb} from './db';

// Project only the status of the latest revision. A cleared answer supersedes older ones.
export async function classifiedAssets(owner:string,ids:string[]) {
  if(!ids.length)return [];
  const result=await getDb().query<{asset_id:string}>(`
    SELECT asset_id FROM (
      SELECT DISTINCT ON (asset_id) asset_id, answers->>'treatment' AS treatment
      FROM asset_paperwork_revisions
      WHERE owner_id=$1 AND asset_id=ANY($2::uuid[]) AND section='accounting'
      ORDER BY asset_id,id DESC
    ) latest WHERE trim(treatment) NOT IN ('','Unknown','Needs review')`,[owner,ids]);
  return result.rows.map(row=>row.asset_id);
}

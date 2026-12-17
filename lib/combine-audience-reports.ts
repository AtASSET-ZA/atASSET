import type {PermissionSelection} from './asset-permissions';
import {financeSummaryRows} from './finance-summary';
import {recordSummaryRows} from './partner-summary';
import {audienceSummary,type AudienceReport,type ReportRow} from './register-audience-report';

export type ReportPart={
  report:AudienceReport;
  ids:string[];
  selection?:PermissionSelection;
  showIndividualFigures:boolean;
  extras:Map<string,ReportRow>;
};

// The endpoint verifies the owner and each live link, including the current
// source for every asset. Never re-project rows using another link's grants.
export function combineAudienceReports(parts:ReportPart[]):AudienceReport {
  if (!parts.length) throw Error('No shared assets selected.');
  const {audience,date}=parts[0].report;
  if (audience!=='Financier' && audience!=='Accountant' && audience!=='Insurer') throw Error('Unsupported summary.');
  const seen=new Set<string>();
  const extras=new Map<string,ReportRow>();
  for(const {report,ids,extras:additional} of parts) {
    if (report.audience!==audience || report.date!==date || report.rows.length!==ids.length) throw Error('Share selection changed.');
    for(const id of ids) {
      if (seen.has(id)) throw Error('Duplicate asset in shared report.');
      seen.add(id);
    }
    for(const [key,metric] of additional) if(!extras.has(key)) extras.set(key,metric);
  }
  const rows=parts.flatMap(part=>part.report.rows);
  const scopes=parts.flatMap(({ids,selection,showIndividualFigures})=>ids.map(()=>({selection,showIndividualFigures})));
  const businessName=[...new Set(parts.map(p=>p.report.businessName).filter(Boolean))].join(' · ');
  const summary=audience==='Financier'
    ? financeSummaryRows(rows,date,parts.flatMap(({report,ids})=>ids.flatMap(id=>report.facilitiesByAsset?.[id] ?? [])),true,undefined,scopes)
    : recordSummaryRows(audience,[...audienceSummary(audience,rows,date),...extras.values()],rows,undefined,date,scopes.map(s=>s.selection));
  return {audience,date,businessName,rows,summary};
}

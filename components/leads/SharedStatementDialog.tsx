'use client';
import {createPortal} from '../WebsitePortal';
import {StatementEditor} from '../AgreementPayments';
import {usePaperworkRecord} from '../RegisterPaperworkRecord';
import LeadActionDialog from './LeadActionDialog';

export default function SharedStatementDialog({initialField,endpoint,title,vatIncluded,onClose,onSaved}:{
  initialField?:'financeCurrentOutstandingExVat'|'balanceDate';
  endpoint:string; title:string; vatIncluded:boolean; onClose:()=>void; onSaved:()=>void;
}) {
  const record=usePaperworkRecord(endpoint+'/role-paperwork?action=statement','finance',true);
  const applicable=record.saved.financeStatus ? record.saved.financeStatus==='Financed' && record.saved.sharedFacility!=='Yes'
    : record.allowedFields?.includes('financeCurrentOutstandingExVat');
  if (!record.loaded || !applicable) {
    return createPortal(<LeadActionDialog title="Statement balance" assetTitle={title} onClose={onClose}>
      <p>{record.error || (record.loaded ? 'An individual financed asset is required.' : 'Loading statement…')}</p>
    </LeadActionDialog>,document.body);
  }
  return <StatementEditor initialField={initialField} assetTitle={title} initialBasis={vatIncluded ? 'Including VAT' : 'Excluding VAT'} data={{version:record.version,shared:false,plan:{start:record.saved.agreementStart || ''},statement:{
    amount:record.saved.financeCurrentOutstandingExVat || '',day:record.saved.balanceDate || '',
  }}} onClose={onClose} onSave={async (version,statement)=>{
    if (version!==record.version || record.conflicts.length) throw Error('The statement changed. Reopen it to review the latest balance.');
    await record.save({financeCurrentOutstandingExVat:statement.amount,balanceDate:statement.day});
    onSaved();
  }}/>;
}

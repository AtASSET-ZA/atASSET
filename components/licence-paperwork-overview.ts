import {licenceReview} from '../lib/paperwork-review';
import {licenceCanRenew, licenceLabels, type LicenceStatus} from '../lib/licence-share-readiness';
import {licenceCardNotice,licenceDisplayDate} from '../lib/licence-summary';
import type {Answers} from '../lib/register-paperwork';
import type {SectionSummary, SectionTile} from './PaperworkSectionOverview';

const icons = {
  'Licence status':'receipt', 'Licence details':'car',
  'Deregistration details':'tag', Notes:'receipt', Documents:'box',
} as const;
export type LicenceSection = keyof typeof icons;
export type LicenceOverviewContext = {documents:number; queuedDocuments:number; draft:boolean};

export const licenceStatusOptions = [
  {value:'yes', label:licenceLabels.yes, description:'Valid licence disc'},
  {value:'expired', label:licenceLabels.expired, description:'Disc has expired'},
  {value:'no', label:licenceLabels.no, description:'No licence held'},
  {value:'deregistered', label:licenceLabels.deregistered, description:'Deregistration confirmed'},
  {value:'unknown', label:licenceLabels.unknown, description:'Confirm later'},
  {value:'not_applicable', label:licenceLabels.not_applicable, description:'No licence required'},
] satisfies Array<{value:LicenceStatus; label:string; description:string}>;

const ready = (caption:string):SectionSummary => ({state:'ready',caption});
const optional = (caption:string):SectionSummary => ({state:'optional',caption});
const partial = (caption:string):SectionSummary => ({state:'partial',caption});
const complete = (caption:string):SectionSummary => ({state:'complete',caption});

export function licenceTile(title:LicenceSection,status:LicenceStatus,recorded:boolean,a:Answers,context:LicenceOverviewContext):SectionTile<LicenceSection> {
  function summary():SectionSummary {
    switch (title) {
      case 'Licence status': {
        if (!recorded) return ready('Choose the current licence status');
        if (status==='deregistration_pending') return partial('Deregistration pending · Confirm current status');
        if (status==='unknown') return partial('Confirm the licence status');
        const notice=licenceCardNotice(status,a.licenseRenewalDate);
        if (notice?.tone==='danger' || notice?.tone==='warning') return complete(notice.label);
        return complete(licenceLabels[status]);
      }
      case 'Licence details': {
        const renewable = licenceCanRenew(status);
        const missing = (field:string, caption:string):SectionSummary => ({...partial(caption),field});
        if (!a.licenseRegistrationNumber?.trim()) return missing('licenseRegistrationNumber','Add the registration number');
        if (renewable && !a.licenseRenewalDate) return missing('licenseRenewalDate','Add the disc expiry date');
        // New asset drafts only expose the registration and disc controls.
        if (!context.draft) {
          if (Object.hasOwn(a,'engineNumber') && !a.engineNumber.trim()) return missing('engineNumber','Add the engine number');
          if (Object.hasOwn(a,'registeredOwner') && !a.registeredOwner.trim()) return missing('registeredOwner','Add the registered owner');
          if (a.titleholderSameAsOwner!=='Yes' && !a.titleholder?.trim()) return missing('titleholder','Add the titleholder');
          if (!a.type?.trim()) return missing('type','Add the required licence type');
        }
        return complete(a.licenseRegistrationNumber+(renewable ? ' · '+licenceDisplayDate(a.licenseRenewalDate) : ''));
      }
      case 'Deregistration details':
        if (a.deregistrationDate) return complete('Confirmed '+licenceDisplayDate(a.deregistrationDate));
        return a.deregistrationReason ? partial('Add the confirmation date') : ready('Add the confirmation date');
      case 'Notes': return a.licenseNote?.trim() ? complete(a.licenseNote.trim()) : optional('Add a licence note');
      case 'Documents':
        if (context.queuedDocuments) return partial('Documents awaiting upload');
        return context.documents ? complete(context.documents+(context.documents===1 ? ' document attached' : ' documents attached')) : optional(licenceCanRenew(status) ? 'Check renewal requirements' : 'Attach licence documents');
    }
  }
  const detail = summary();
  if (context.draft && title!=='Documents' && detail.state==='complete') {
    detail.caption+=' · Save with asset';
    if (status!=='no') detail.state='partial';
  }
  const review = licenceReview(title,status,a);
  if (review && detail.state==='complete') detail.state='partial';
  return {title,icon:icons[title],...detail,...review};
}

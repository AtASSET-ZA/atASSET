import {licenceReview} from '../lib/paperwork-review';
import {licenceCanRenew, licenceLabels, type LicenceStatus} from '../lib/licence-share-readiness';
import {licenceDisplayDate} from '../lib/licence-summary';
import type {Answers} from '../lib/register-paperwork';
import type {SectionSummary, SectionTile} from './PaperworkSectionOverview';

const icons = {
  'Licence status':'receipt', 'Licence details':'car', 'First application':'receipt',
  Deregistration:'tag', Notes:'receipt', Documents:'box',
} as const;
export type LicenceSection = keyof typeof icons;
export type LicenceOverviewContext = {documents:number; queuedDocuments:number; draft:boolean};

export const licenceStatusOptions = [
  {value:'yes', label:licenceLabels.yes, description:'Valid licence disc'},
  {value:'expired', label:licenceLabels.expired, description:'Disc has expired'},
  {value:'deregistration_pending',label:licenceLabels.deregistration_pending,description:'Application submitted'},
  {value:'deregistered', label:licenceLabels.deregistered, description:'Deregistration confirmed'},
  {value:'no', label:licenceLabels.no, description:'No licence held'},
  {value:'unknown', label:licenceLabels.unknown, description:'Confirm later'},
  {value:'not_applicable', label:licenceLabels.not_applicable, description:'No licence required'},
] satisfies Array<{value:LicenceStatus; label:string; description:string}>;

export const firstApplicationCopy = {
  subtitle:'Has the first licence application for this asset been submitted?',
  captions:{Yes:'Record the application date and reference', No:'An application has not been submitted', Unknown:'Check with the person handling the application'} as Record<string,string>,
};

const ready = (caption:string):SectionSummary => ({state:'ready',caption});
const optional = (caption:string):SectionSummary => ({state:'optional',caption});
const partial = (caption:string):SectionSummary => ({state:'partial',caption});
const complete = (caption:string):SectionSummary => ({state:'complete',caption});

export function licenceTile(title:LicenceSection,status:LicenceStatus,recorded:boolean,a:Answers,context:LicenceOverviewContext):SectionTile<LicenceSection> {
  function summary():SectionSummary {
    switch (title) {
      case 'Licence status': {
        if (!recorded) return ready('Choose the current licence status');
        if (status==='unknown') return partial('Confirm the licence status');
        return complete(licenceLabels[status]);
      }
      case 'Licence details': {
        const renewable = licenceCanRenew(status);
        if (status==='no' && !a.licenseRegistrationNumber) return optional('Add registration when available');
        if (!a.licenseRegistrationNumber && !a.type && !a.licenseRenewalDate)
          return ready(renewable ? 'Add registration and disc details' : 'Add the registration number');
        if (!a.licenseRegistrationNumber) return partial('Add the registration number');
        if (renewable && !a.licenseRenewalDate) return partial('Add the disc expiry date');
        if (a.renewalPending==='Awaiting disc' && renewable) return {...partial('Renewal submitted · Awaiting disc'),field:'renewalPending'};
        return complete([a.licenseRegistrationNumber,renewable && a.licenseRenewalDate && licenceDisplayDate(a.licenseRenewalDate)].filter(Boolean).join(' · '));
      }
      case 'First application':
        if (!a.firstApplication) return ready('Confirm application status');
        if (a.firstApplication==='Unknown') return partial('Confirm the application status');
        if (a.firstApplication==='No') return complete('No application underway');
        if (!a.applicationDate) return partial('Add the application date');
        return complete([licenceDisplayDate(a.applicationDate),a.applicationReference].filter(Boolean).join(' · '));
      case 'Deregistration':
        if (!a.deregistrationSubmitted && !a.deregistrationDate && !a.deregistrationReference && !a.deregistrationReason)
          return ready(status==='deregistered' ? 'Add the deregistration confirmation' : 'Add the submitted request');
        if (status==='deregistered') return a.deregistrationDate ? complete('Confirmed '+licenceDisplayDate(a.deregistrationDate)) : partial('Add the confirmation date');
        return a.deregistrationSubmitted ? complete('Submitted '+licenceDisplayDate(a.deregistrationSubmitted)) : partial('Add the submission date');
      case 'Notes': return a.licenseNote?.trim() ? complete(a.licenseNote.trim()) : optional('Add a licence note');
      case 'Documents':
        if (context.queuedDocuments) return partial('Documents awaiting upload');
        return context.documents ? complete(context.documents+(context.documents===1 ? ' document attached' : ' documents attached')) : optional('Attach licence documents');
    }
  }
  const detail = summary();
  return {title,icon:icons[title],...(context.draft && title!=='Documents' && detail.state==='complete' ? partial(detail.caption+' · Save with asset') : detail),...licenceReview(title,status,a)};
}

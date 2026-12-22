import {Suspense} from 'react';
import AppHeader from '../../../components/AppHeader';
import EmailShareDialog from '../../../components/EmailShareDialog';
import MaintenanceReminderDialog from '../../../components/MaintenanceReminderDialog';
export const dynamic='force-dynamic';
export const metadata={title:'Maintenance reminder',robots:{index:false,follow:false},referrer:'no-referrer' as const};
export default function Page({params:{id},searchParams}:{params:{id:string};searchParams:{share?:string;view?:string;work?:string}}){
 const mode=searchParams.share;
 return <><Suspense fallback={null}><AppHeader active="none"/></Suspense>
   {/^(job-[a-f0-9-]{36}|preview-(assigned|soon|due|overdue))$/.test(id)&&(mode==='qr'||mode==='copy')
     ? <EmailShareDialog key={id} id={id} work={searchParams.work}/>
     : <MaintenanceReminderDialog id={id} details={searchParams.view==='details'}/>}
 </>;
}

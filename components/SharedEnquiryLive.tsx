'use client';
import {shareVisitId} from '../lib/share-visit-id';
import { useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';

/** Mounted only after an authorised enquiry has been opened, never for previews. */
export default function SharedEnquiryLive({token,recordActivity=true}:{token:string;recordActivity?:boolean}) {
    const router = useRouter();
    const current = useRef({token:'',visit:''});
    useEffect(() => {
        if (current.current.token !== token) current.current={token,visit:shareVisitId()};
        const {visit}=current.current;
        let stopped=false, recorded=false, pending=false, retries=0, timer:number|undefined;
        async function record() {
            if (!recordActivity || stopped || pending || document.visibilityState!=='visible') return;
            pending=true;
            const opening=!recorded;
            try {
                const response=await fetch(`/api/asset-share-links/${token}/activity${opening ? '?opening=1' : ''}`, {
                    method:'POST',credentials:'include',cache:'no-store',keepalive:opening,headers:{'x-share-visit':visit}
                });
                if (response.ok) recorded=true;
                else if (!stopped && response.status<500) router.refresh();
            } catch { /* Retry with the same visit ID when the network recovers. */ }
            finally { pending=false; }
            if (!stopped && !recorded && ++retries<=3) timer=window.setTimeout(record,1000*retries);
        }
        const refresh=()=>{
            if (document.visibilityState!=='visible') return;
            router.refresh();
            void record();
        };
        void record();
        const interval=window.setInterval(refresh,30000);
        window.addEventListener('focus',refresh);
        document.addEventListener('visibilitychange',refresh);
        return ()=>{stopped=true;window.clearTimeout(timer);window.clearInterval(interval);
            window.removeEventListener('focus',refresh);document.removeEventListener('visibilitychange',refresh);};
    },[token,router,recordActivity]);
    return null;
}

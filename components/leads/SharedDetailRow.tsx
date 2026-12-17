import type { ReactNode } from 'react';
import { savedDetail } from '../../lib/asset-display-details';
import { ownerInlineLengths, type OwnerInlineField } from '../../lib/owner-inline-fields';
import type { FactEditor } from '../../lib/shared-fact-editor';
import { OwnerDetailRow } from '../asset-register/OwnerDetailRow';

export type InlineTarget = { endpoint:string; assetTitle:string; onSaved:()=>void };

// Only use this row after resolving the recipient's permitted full-form editor.
// The server rechecks that grant and the original value under the update lock.
export default function SharedDetailRow({target,editor,value,label,icon,className,ariaLabel,onEdit,children,guidance}:{
  target?:InlineTarget; editor:FactEditor; value:string|number; label:string; icon:string;
  className:string; ariaLabel:string; onEdit:(editor:FactEditor,button:HTMLButtonElement)=>void;
  children:ReactNode; guidance?:string;
}) {
  const key=editor.field ?? editor.paperworkKey ?? editor.action;
  const open=(button:HTMLButtonElement)=>onEdit(editor,button);
  if (!target || !Object.hasOwn(ownerInlineLengths,key)) {
    return <button type="button" className={className} aria-label={ariaLabel} data-guidance={guidance}
      onClick={event=>open(event.currentTarget)}>{children}</button>;
  }
  const field=key as OwnerInlineField;
  const original=savedDetail(value);
  return <OwnerDetailRow key={target.endpoint+field} label={label} icon={icon} value={original}
    assetTitle={target.assetTitle} ariaLabel={ariaLabel} buttonClassName={className} onOpen={open}
    inline={{value:original,maxLength:ownerInlineLengths[field],async save(next,expected) {
      if (!next.trim()) throw new Error('Open the full form to clear this field.');
      const response=await fetch(target.endpoint,{
        method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({field,value:next,expected}),
      });
      const result=await response.json().catch(()=>null);
      if (!response.ok || !result?.ok) throw new Error(result?.error || 'Could not save this change. Please try again.');
      target.onSaved();
    }}}>{children}</OwnerDetailRow>;
}

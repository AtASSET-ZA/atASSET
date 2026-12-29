'use client';

export default function SharedCostChoice({value,onChange,disabled}:{value?:boolean;onChange:(next:boolean|undefined)=>void;disabled?:boolean}) {
  return <select aria-label="How can this business submit costs?" disabled={disabled}
    style={{maxWidth:'100%',minWidth:0,border:'1px solid #b4c7ce',borderRadius:8,padding:8,font:'inherit',color:'inherit',background:'var(--app-surface,#fff)'}}
    value={value===undefined?'auto':value?'invoice':'ledger'}
    onChange={e=>onChange(e.target.value==='auto'?undefined:e.target.value==='invoice')}>
    <option value="auto">Invoice only when costs sync</option>
    <option value="invoice">Upload invoices only</option>
    <option value="ledger">Add costs directly</option>
  </select>;
}

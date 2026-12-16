'use client';

import {useState} from 'react';
import {useSearchParams} from 'next/navigation';
import Register, {AssetVatValueField} from '../../app/asset-register/asset-register-client';
import {PaperworkMoneyField} from '../../components/AccountingPaperworkField';
import AssetNetAmountField from '../../components/asset-register/AssetNetAmountField';
import SharedAssetVatField from '../../components/leads/SharedAssetVatField';
import InsurancePremiumField from '../../components/InsurancePremiumField';
import AssetSheetVat from '../../components/asset-register/AssetSheetVat';
import type {SheetBasis} from '../../lib/asset-sheet';
import ui from '../../components/AssetPaperworkFields.module.css';
import registerStyles from '../../app/asset-register/page.module.css';
import layout from '../../app/asset-register/asset-update-refinements.module.css';

const initial = {
  current:'831600', replacement:'1400000', acquisitionCost:'1200000', vatBasis:'Excluding VAT',
  residual:'100000', residualVat:'Excluding VAT',
};
const registerAmounts = {current:'Current value', replacement:'Replacement price'};
const bookAmounts = {acquisitionCost:'Acquisition cost', residual:'Residual value', carrying:'Carrying amount', accumulated:'Accumulated depreciation'};

export default function VatFixture() {
  const page = useSearchParams().get('page');
  const [values,setValues] = useState<Record<string,string>>(initial);
  const [insurance,setInsurance] = useState<Record<string,string>>({vatBasis:'Excluding VAT'});
  const changeInsurance = (key:string,value:string)=>setInsurance(current=>({...current,[key]:value}));
  const [sheet,setSheet] = useState<SheetBasis>('');
  const change = (key:string,value:string)=>setValues(current=>({...current,[key]:value}));
  if (page === 'register') return <Register/>;
  return <main style={{maxWidth:1150,margin:'1rem auto',padding:12}}>
    <div className={`${registerStyles.assetFormModal} ${layout.pagedDialog}`}>
      <div className={layout.detailsStack}>
        <div data-details-section="values" className={`${registerStyles.assetValueBoxGrid} ${layout.valueGrid}`}>
          {Object.entries(registerAmounts).map(([key,label])=>
            <AssetVatValueField key={key} label={label} value={values[key] ?? ''} placeholder="Optional"
              className={key==='current'?registerStyles.manualValueField:registerStyles.manualReplacementValueField}
              initialVatMode="excluded" onOpen={page === 'edit-values' ? () => {} : undefined} onChange={value=>change(key,value)}/>)}
          <PaperworkMoneyField className={registerStyles.field} field={{key:'scheduledAmount', label:'Insured value',type:'money'}} answers={insurance} change={changeInsurance}/>
        </div>
      </div>
    </div>
    <PaperworkMoneyField field={{key:'scheduledAmount',label:'Sum insured',type:'money'}} answers={insurance} change={changeInsurance}/>
    <output data-insurance>{JSON.stringify(insurance)}</output>
    <div className={ui.fields}>{Object.entries(bookAmounts).map(([key,label])=>
      <PaperworkMoneyField key={key} field={{key,label,type:'money'}} answers={values} change={change}/>)}</div>
    <AssetNetAmountField label="Payment amount" className="" value={values.payment ?? ''} onChange={value=>change('payment',value)}/>
    <SharedAssetVatField label="Shared value" value={values.current} onChange={value=>change('current',value)}/>
    <div className={ui.fields} data-insurance-layout="individual">
      <InsurancePremiumField name="assetPremium" label="Premium" value="300" period={insurance.period}
        onChange={(_,period)=>changeInsurance('period',period)}/>
    </div>
    <output data-record>{JSON.stringify(values)}</output>
    <AssetSheetVat fields={['value','replacement','insuredValue']} basis={sheet} onChange={setSheet}/>
    <output data-sheet>{JSON.stringify(sheet)}</output>
  </main>;
}

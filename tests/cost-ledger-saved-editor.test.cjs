const assert = require('node:assert/strict');
const {test} = require('node:test');
const {readFileSync} = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');

const client = readFileSync('app/my-invoices/my-invoices-client.tsx', 'utf8');
const functions = ts.createSourceFile('client.tsx',client,ts.ScriptTarget.Latest,true);
const names = ['editInvoice','draftFromInvoice','manualCostSteps','returnToCostForm','continueManualCostWizard'];
const code = [];
function collect(node) {
  if (ts.isFunctionDeclaration(node) && names.includes(node.name?.text)) code.push(node.getText());
  ts.forEachChild(node,collect);
}
collect(functions);
const script = new vm.Script(ts.transpile(code.join('\n'),{target:ts.ScriptTarget.ES2020}));

function editor() {
  const state = {
    dateOnly:false, editingInvoiceId:null, desktop:{allow:()=>true}, derivedAmount:{}, costGuide:{validate:()=>true},
    formatMoneyWithCents:String, formatInvoiceMoneyInput:String, formatInvoiceUsageInput:String,
  };
  for (const [,first,rest] of code.join('\n').matchAll(/\bset([A-Z])(\w*)\(/g)) {
    state['set'+first+rest] = value => { state[first.toLowerCase()+rest] = value; };
  }
  script.runInNewContext(state);
  return state;
}

for (const source of ['automatic','manual']) {
  test(source+' saved costs stay in the step editor through category and asset changes',()=>{
    const s = editor();
    const document = {id:'doc',rawExtractedText:'original'};
    s.editInvoice({id:'cost',assetId:'asset',source,document,invoiceDocumentId:'doc',
      usageReading:50,usageMetric:'hours',totalIncVat:115}, {id:'asset',usageMetric:'hours'});
    assert.equal(s.flow,'manual-form');
    assert.equal(s.editingInvoiceId,'cost');
    assert.equal(s.draft.source,source);
    assert.equal(s.draft.invoiceDocumentId,'doc');
    assert.equal(s.draft.usageReading,'50');
    assert.equal(s.uploadedDocument,document);
    s.manualSteps = s.manualCostSteps(true,false);
    for(const [index,step] of ['details','usage','work','attachment','confirm'].entries()){
      assert.equal(s.manualCostWizardStep,step);
      s.manualIndex=index;
      if(step==='work'||step==='confirm'){
        s.flow=step==='work'?'form-category':'review-asset';
        s.returnToCostForm();
        assert.equal(s.flow,'manual-form');
        assert.equal(s.manualCostWizardStep,step);
      }
      if(step!=='confirm') s.continueManualCostWizard();
    }
  });
}

test('new capture review and fuel editing remain separate',()=>{
  const s=editor();
  s.draft={source:'automatic'};
  s.returnToCostForm();
  assert.equal(s.flow,'review');
  s.editInvoice({id:'slip',source:'fuel_slip'},{});
  assert.equal(s.fuelCostInvoiceId,'slip');
});

test('a date correction reaches confirmation only after details validate',()=>{
  const s=editor();
  s.editInvoice({id:'cost',source:'manual',invoiceDate:null,totalIncVat:100}, {id:'asset',usageMetric:'none'});
  s.manualSteps=s.manualCostSteps(false,false);
  s.manualIndex=0;
  s.dateOnly=true;
  s.costGuide.validate=()=>false;
  s.continueManualCostWizard();
  assert.equal(s.manualCostWizardStep,'details');
  s.costGuide.validate=()=>true;
  s.continueManualCostWizard();
  assert.equal(s.manualCostWizardStep,'confirm');
});

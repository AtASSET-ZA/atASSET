import test from 'node:test';
import assert from 'node:assert/strict';
import loadTs from './helpers/load-ts.cjs';
const {measuredUsage,measuredDueDate,forecastCountdown,usageToday}=loadTs('lib/average-usage-math.ts');
const today='2026-12-23';
const sample=(date,value,metric='hours')=>({date,value,metric});
test('average uses elapsed days, closing readings and matching units only',()=>{
  const rate=measuredUsage([sample('2026-09-01',2),sample(today,5000),sample(today,4995),
    sample('2026-12-13',4950),sample('2026-12-01',560,'km'),sample('2026-12-24',5100),
    sample('',0),sample('2026-11-31',4900)],'hours',today);
  assert.equal(rate.daily,5);
  assert.equal(rate.annual,1825);
  assert.equal(rate.monthly,1825/12);
  assert.equal(measuredUsage([sample(today,5),sample(today,6)],'hours',today),null);
  assert.equal(measuredUsage([sample(today,70,'percentage')],'percentage',today),null);
});
test('countdown stays anchored to the last confirmed reading across month and year boundaries',()=>{
  const rate=measuredUsage([sample('2026-12-11',4900,'km'),sample('2026-12-21',5000,'km')],'km',today);
  const due=measuredDueDate(rate,5250,5000,null,today);
  assert.equal(due,'2027-01-15');
  assert.equal(forecastCountdown(due,today),'About 23 days left');
  assert.equal(forecastCountdown(due,'2027-01-14'),'About 1 day left');
  assert.equal(forecastCountdown(due,'2027-01-16'),'Estimate passed');
  assert.equal(usageToday(new Date('2026-12-22T22:00:00Z')),today);
  assert.equal(measuredDueDate(rate,5250,5000,'2026-12-28',today),null);
  assert.equal(measuredDueDate(rate,5250,5000,null,'2027-01-22'),null);
  assert.equal(measuredDueDate(rate,5250,5150,null,today),null);
  assert.equal(measuredDueDate(rate,5000,5000,null,today),null);
});
test('ignore resets and do not forecast idle equipment or impossible jumps',()=>{
  const reset=[sample('2026-12-01',900),sample('2026-12-20',2)];
  assert.equal(measuredUsage(reset,'hours',today),null);
  assert.equal(measuredUsage([...reset,sample(today,8)],'hours',today).daily,2);
  assert.equal(measuredUsage([...reset,sample(today,200)],'hours',today),null);
  assert.equal(measuredDueDate(measuredUsage([...reset,sample(today,2)],'hours',today),10,2,null,today),null);
});

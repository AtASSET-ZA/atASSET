const assert = require('node:assert/strict');

module.exports = async function checkPhotoRail(page, name) {
  const toggle = '[data-photos-collapsed] button[data-tooltip="Hide photos"]';
  const show = '[data-photos-collapsed] button[data-tooltip="Show photos"]';
  const before = await page.$eval(toggle, button => {
    const body = button.closest('[data-photos-collapsed]');
    const gallery = document.getElementById(button.getAttribute('aria-controls'));
    return {width:body.lastElementChild.offsetWidth, src:gallery.querySelector('img')?.src,
      visible:button.offsetWidth>0, photos:gallery.offsetWidth>0};
  });
  assert.ok(before.photos,name+' gallery is available');
  if(page.viewport().width<=860) {
    assert.equal(before.visible,false,name+' uses the stacked mobile gallery');
    return;
  }
  const alignment=await page.$eval(toggle,button=>{
    const panel=button.closest('[data-photos-collapsed]').lastElementChild;
    const gallery=document.getElementById(button.getAttribute('aria-controls'));
    const frame=gallery.querySelector('[class*="previewWrap"]');
    const matches=()=>{
      const left=frame.getBoundingClientRect(),right=panel.getBoundingClientRect();
      const control=button.getBoundingClientRect();
      const stage=frame.firstElementChild.getBoundingClientRect();
      const bottom=frame.children.length>1 ? frame.lastElementChild.getBoundingClientRect().top : left.bottom;
      if (bottom-stage.bottom>24 || stage.bottom>left.bottom+1) return false;
      return Math.abs(left.top-right.top)<2 && Math.abs(left.bottom-right.bottom)<2 &&
        Math.abs(control.top+control.height/2-right.top-right.height/2)<2;
    };
    const initial=matches();
    const extra=document.createElement('div');
    extra.style.height='24rem';
    panel.append(extra);
    const taller=matches();
    extra.remove();
    return {initial,taller,restored:matches()};
  });
  assert.deepEqual(alignment,{initial:true,taller:true,restored:true},name+' gallery follows the details height');
  if(process.env.PHOTO_RAIL_OUTPUT) await page.screenshot({path:require('node:path').join(process.env.PHOTO_RAIL_OUTPUT,name+'-expanded.png'),fullPage:true});
  await page.click(toggle);
  await page.waitForSelector(show,{visible:true});
  const result=await page.$eval(show,async button=>{
    const body=button.closest('[data-photos-collapsed]');
    await Promise.all(body.getAnimations().map(animation=>animation.finished));
    const panel=body.lastElementChild;
    const rail=button.getBoundingClientRect();
    return {
      hidden:document.getElementById(button.getAttribute('aria-controls')).offsetWidth===0,
      wider:panel.offsetWidth, aligned:rail.right<=panel.getBoundingClientRect().left && rail.width<60 &&
        Math.abs(rail.top-panel.getBoundingClientRect().top)<2 &&
        Math.abs(rail.bottom-panel.getBoundingClientRect().bottom)<2,
      fits:[body,panel,...panel.querySelectorAll('button,strong')].every(el=>el.scrollWidth<=el.clientWidth+2)
    };
  });
  assert.ok(result.hidden && result.aligned && result.wider>before.width && result.fits,name+JSON.stringify(result));
  if(process.env.PHOTO_RAIL_OUTPUT) await page.screenshot({path:require('node:path').join(process.env.PHOTO_RAIL_OUTPUT,name+'.png'),fullPage:true});
  await page.focus(show);
  await page.keyboard.press('Enter');
  await page.waitForSelector(toggle,{visible:true});
  assert.equal(await page.$eval(toggle,button=>document.getElementById(button.getAttribute('aria-controls')).querySelector('img')?.src),
    before.src,name+' restores the selected photo');
  console.log('PASS photo rail',name);
};

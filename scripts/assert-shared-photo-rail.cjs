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
  await page.click(toggle);
  await page.waitForSelector(show,{visible:true});
  const result=await page.$eval(show,async button=>{
    const body=button.closest('[data-photos-collapsed]');
    await Promise.all(body.getAnimations().map(animation=>animation.finished));
    const panel=body.lastElementChild;
    const rail=button.getBoundingClientRect();
    return {
      hidden:document.getElementById(button.getAttribute('aria-controls')).offsetWidth===0,
      wider:panel.offsetWidth, aligned:rail.right<=panel.getBoundingClientRect().left && rail.width<60,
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

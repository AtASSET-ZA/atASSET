const assert = require('node:assert/strict');

// Check pixels in the browser's rendered PNG. A running CSS animation can
// still be invisible when another rule overrides its animated property.
module.exports = async function assertPaperworkPulse(page, label) {
  await page.waitForSelector('[data-guidance]', {visible:true, timeout:4000});
  const clip = await page.evaluate(() => {
    const target = document.querySelector('[data-guidance]');
    target.scrollIntoView({block:'center',behavior:'instant'});
    const rect = target.getBoundingClientRect();
    return {x:rect.left+scrollX-10,y:rect.top+scrollY-10,width:rect.width+20,height:rect.height+20};
  });
  // Restart at zero, then compare the two phases without racing the clock.
  const paused = await page.addStyleTag({content:'[data-guidance] { animation-name: none !important; }'});
  await page.evaluate(()=>getComputedStyle(document.querySelector('[data-guidance]')).animationName);
  await paused.evaluate(node=>{node.textContent='[data-guidance] { animation-play-state: paused !important; }';});
  async function sample(phase) {
    await page.evaluate(phase => {
      const pulses = document.getAnimations().filter(a=>a.animationName?.includes('paperworkPulse'));
      if (pulses.length!==1 || pulses[0].effect.target!==document.querySelector('[data-guidance]'))
        throw Error('Expected one visible paperwork pulse, found '+pulses.length);
      const animation = pulses[0];
      const style = animation.effect.target.style;
      style.animationDelay = -phase*animation.effect.getTiming().duration+'ms';
    }, phase);
    const png = await page.screenshot({clip,encoding:'base64'});
    return page.evaluate(async png => {
      const img = new Image();
      img.src = 'data:image/png;base64,'+png;
      await img.decode();
      const canvas = document.createElement('canvas');
      canvas.width = img.width;
      canvas.height = img.height;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img,0,0);
      const pixels = ctx.getImageData(0,0,img.width,img.height).data;
      let count = 0;
      for(let i=0;i<pixels.length;i+=4)
        if(pixels[i]-pixels[i+1]>50 && pixels[i]-pixels[i+2]>85) count++;
      return count;
    }, png);
  }
  const low = await sample(0);
  const high = await sample(.5);
  await page.$eval('[data-guidance]',el=>{
    el.style.removeProperty('animation-delay');
  });
  await paused.evaluate(node=>node.remove());
  assert.ok(high-low > 6*(clip.width+clip.height),label+' needs a visible thick ring');
  console.log('PASS',label,'pulse pixels',low,'to',high);
};

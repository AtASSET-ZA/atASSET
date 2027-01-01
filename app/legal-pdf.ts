import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';

// Read even closed sections from the same server-rendered document.
export async function saveLegalPdf(root: HTMLElement, title: string, version: string) {
  const pdf = await PDFDocument.create();
  pdf.setTitle('atASSET | ' + title);
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const green = rgb(.03,.24,.17);
  function sheet() {
    const page = pdf.addPage([595,842]);
    page.drawText('atASSET   /   ' + title, {x:44,y:794,font:bold,size:16,color:green});
    page.drawText('Version ' + version + '     |     Page ' + pdf.getPageCount(), {x:44,y:30,font:regular,size:10});
    return page;
  }
  let page = sheet(), y = 756;
  for (const node of Array.from(root.querySelectorAll('summary,h3,p,li'))) {
    const heading = node.tagName === 'SUMMARY' || node.tagName === 'H3';
    const font = heading ? bold : regular;
    const size = heading ? 14 : 11;
    const text = (node.tagName === 'LI' ? '• ' : '') + node.textContent!.trim();
    let line = '';
    if (heading) y -= 8;
    function flush() {
      if (y < (heading ? 104 : 58)) { page = sheet(); y = 756; }
      page.drawText(line, {x:44,y,font,size,color:heading ? green : rgb(.1,.14,.13)});
      y -= size + 5;
      line = '';
    }
    for (const word of text.split(/\s+/)) {
      if (font.widthOfTextAtSize(line + ' ' + word, size) > 506) flush();
      line += (line ? ' ' : '') + word;
    }
    flush();
    y -= 6;
  }
  const data = await pdf.save();
  const link = document.createElement('a');
  link.download = 'atASSET-' + title.replaceAll(' ', '-') + '-' + version + '.pdf';
  link.href = URL.createObjectURL(new Blob([new Uint8Array(data)], {type:'application/pdf'}));
  link.click();
  setTimeout(()=>URL.revokeObjectURL(link.href), 60000);
}

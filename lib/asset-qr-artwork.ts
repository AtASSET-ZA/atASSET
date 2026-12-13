import { create } from 'qrcode';

type Matrix = ReturnType<typeof create>['modules'];

// Coordinates are in QR modules. A single path avoids seams between adjacent cells.
function square(x: number, y: number, size: number, radius: number) {
  const endX = x + size, endY = y + size;
  return `M${x + radius} ${y}H${endX - radius}Q${endX} ${y} ${endX} ${y + radius}V${endY - radius}Q${endX} ${endY} ${endX - radius} ${endY}H${x + radius}Q${x} ${endY} ${x} ${endY - radius}V${y + radius}Q${x} ${y} ${x + radius} ${y}Z`;
}

// Two backing sheets, drawn behind the front tile in a 100-unit square.
const sheets = 'M17 14Q10 15 10 23V80Q10 90 20 90H77Q85 90 86 83H26Q17 83 17 74Z' +
  'M7 25Q0 26 0 33V90Q0 100 10 100H67Q75 100 76 93H16Q7 93 7 84Z';
const frameSheets = 'M13 14Q8 15 8 23V82Q8 92 18 92H77Q85 92 86 87H23Q13 87 13 77Z' +
  'M5 23Q0 24 0 32V90Q0 100 10 100H68Q76 100 77 95H15Q5 95 5 85Z';
const logo = sheets + square(20, 0, 80, 12) +
  'M79 70L88 63L79 55V60H59A22 22 0 1 1 81 38Q81 47 77 47Q74 47 74 43V25H67V28A14 14 0 1 0 68 48Q71 54 77 54Q87 54 87 38A28 28 0 1 0 59 66H79Z' +
  'M67 39A7.5 7.5 0 1 1 52 39A7.5 7.5 0 1 1 67 39Z';

function logoBox(matrix: Matrix) {
  const centre = (matrix.size - 1) / 2;
  // Leave alignment patterns intact on dense codes, even when one sits dead centre.
  for (let radius = Math.min(5, Math.floor(matrix.size / 7)); radius >= 2; radius--) {
    for (let shift = 0; shift <= centre - radius; shift++) {
      for (const [x, y] of [[centre, centre + shift], [centre, centre - shift], [centre + shift, centre], [centre - shift, centre]]) {
        let clear = true;
        for (let row = y - radius; clear && row <= y + radius; row++) {
          for (let col = x - radius; col <= x + radius; col++) {
            if (matrix.isReserved(row, col)) { clear = false; break; }
          }
        }
        if (clear) return { x: x - radius, y: y - radius, size: 2 * radius + 1 };
      }
    }
  }
  return null;
}

export function assetQrArtwork(value: string) {
  const { modules } = create(value, { errorCorrectionLevel: 'H' });
  const n = modules.size;
  const box = logoBox(modules);
  const finders = [[0, 0], [n - 7, 0], [0, n - 7]];
  const cells = finders.map(([x, y]) =>
    square(x, y, 7, 1.6) + square(x + 1, y + 1, 5, 0.8) + square(x + 2, y + 2, 3, 0.6));
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      if (!modules.get(y, x)) continue;
      if (finders.some(([a, b]) => x >= a && x < a + 7 && y >= b && y < b + 7)) continue;
      if (box && x >= box.x && x < box.x + box.size && y >= box.y && y < box.y + box.size) continue;
      cells.push(square(x, y, 1, 0.27));
    }
  }

  // Four clear modules between the code and the inside edge of the frame.
  const front = n + 12;
  const size = front / 0.84;
  const offset = size - front;
  const paths = [
    { d: cells.join(''), transform: `translate(${offset + 6} 6)` },
    { d: square(offset, 0, front, 6) + square(offset + 1.6, 1.6, front - 3.2, 4.4), transform: '' },
    { d: frameSheets, transform: `scale(${size / 100})` },
  ];
  if (box) paths.push({ d: logo, transform: `translate(${offset + 6.8 + box.x} ${6.8 + box.y}) scale(${(box.size - 1.6) / 100})` });
  return { size: size + 2, paths: paths.map(path => ({
    d: path.d, transform: ('translate(1 1) ' + path.transform).trim(),
  })) };
}

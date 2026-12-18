// Рассчитывает точки подписей стран и добавляет их в assets/json/countries.geo.json.
// Запуск из папки website:  node tools/build-map-labels.mjs
//
// Для каждой страны:
//   lp — [широта, долгота] «визуального центра» самого большого её участка суши
//        (полюс недоступности: точка, дальше всего от границ, — подпись не вылезет за край);
//   lz — минимальный зум, с которого подпись помещается внутри страны.
import fs from 'node:fs';
import { countryByCode } from '../assets/js/data/countries.js';

const FILE = new URL('../assets/json/countries.geo.json', import.meta.url);
const TILE = 256;                 // ширина мира в пикселях на зуме 0
const CHAR_PX = 6.2;              // средняя ширина буквы подписи (11px Inter, заглавные)
const MIN_Z = 3, MAX_Z = 7;

// Web Mercator в «пикселях зума 0»
const project = ([lng, lat]) => {
    const s = Math.sin(Math.max(-85, Math.min(85, lat)) * Math.PI / 180);
    return [(lng + 180) / 360 * TILE, (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * TILE];
};
const unproject = ([x, y]) => {
    const n = Math.PI - 2 * Math.PI * y / TILE;
    return [+(Math.atan(Math.sinh(n)) * 180 / Math.PI).toFixed(3), +(x / TILE * 360 - 180).toFixed(3)];
};

const ringArea = (r) => { let a = 0; for (let i = 0, j = r.length - 1; i < r.length; j = i++) a += (r[j][0] + r[i][0]) * (r[j][1] - r[i][1]); return Math.abs(a / 2); };

function pointToPolygonDist(x, y, poly) {
    let inside = false, min = Infinity;
    for (const ring of poly) {
        for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
            const [ax, ay] = ring[i], [bx, by] = ring[j];
            if ((ay > y) !== (by > y) && x < (bx - ax) * (y - ay) / (by - ay) + ax) inside = !inside;
            const dx = bx - ax, dy = by - ay, len = dx * dx + dy * dy;
            let t = len ? ((x - ax) * dx + (y - ay) * dy) / len : 0;
            t = Math.max(0, Math.min(1, t));
            const ex = ax + t * dx - x, ey = ay + t * dy - y;
            min = Math.min(min, ex * ex + ey * ey);
        }
    }
    return (inside ? 1 : -1) * Math.sqrt(min);
}

// Полюс недоступности (алгоритм polylabel, упрощённый)
function polylabel(poly, precision = 0.01) {
    let [minX, minY, maxX, maxY] = [Infinity, Infinity, -Infinity, -Infinity];
    for (const [x, y] of poly[0]) { minX = Math.min(minX, x); minY = Math.min(minY, y); maxX = Math.max(maxX, x); maxY = Math.max(maxY, y); }
    const cell = (x, y, h) => ({ x, y, h, d: pointToPolygonDist(x, y, poly), get max() { return this.d + this.h * Math.SQRT2; } });
    const size = Math.min(maxX - minX, maxY - minY) || 1e-6;
    let h = size / 2, queue = [];
    for (let x = minX; x < maxX; x += size) for (let y = minY; y < maxY; y += size) queue.push(cell(x + h, y + h, h));
    let best = cell((minX + maxX) / 2, (minY + maxY) / 2, 0);
    while (queue.length) {
        queue.sort((a, b) => b.max - a.max);
        const c = queue.shift();
        if (c.d > best.d) best = c;
        if (c.max - best.d <= precision) continue;
        const k = c.h / 2;
        queue.push(cell(c.x - k, c.y - k, k), cell(c.x + k, c.y - k, k), cell(c.x - k, c.y + k, k), cell(c.x + k, c.y + k, k));
    }
    return best;
}

const geo = JSON.parse(fs.readFileSync(FILE, 'utf8'));
let n = 0;
for (const f of geo.features) {
    const name = countryByCode(f.properties.code);
    delete f.properties.lp; delete f.properties.lz;
    if (!name) continue;
    const polys = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates;
    const projected = polys.map(p => p.map(r => r.map(project)));
    const main = projected.reduce((a, b) => ringArea(b[0]) > ringArea(a[0]) ? b : a);
    const best = polylabel(main, 0.005);

    // Подпись помещается, если ширина страны в точке подписи (≈ 2·радиус вписанного круга × 2)
    // и общий размер участка суши на этом зуме больше ширины текста.
    let [minX, maxX] = [Infinity, -Infinity];
    for (const [x] of main[0]) { minX = Math.min(minX, x); maxX = Math.max(maxX, x); }
    const textW = Math.max(...name.split(/[\s-]/).map(w => w.length)) * CHAR_PX;
    let lz = MAX_Z;
    for (let z = MIN_Z; z <= MAX_Z; z++) {
        const k = 2 ** z;
        if ((maxX - minX) * k >= textW * 1.3 && best.d * 2 * k >= 14) { lz = z; break; }
    }
    f.properties.lp = unproject([best.x, best.y]);
    f.properties.lz = lz;
    n++;
}
fs.writeFileSync(FILE, JSON.stringify(geo));
const byZ = {};
for (const f of geo.features) if (f.properties.lz) byZ[f.properties.lz] = (byZ[f.properties.lz] || 0) + 1;
console.log(`Подписи: ${n} стран, по зумам:`, byZ);

"""
Сборка облегчённой карты стран для игры.

Исходник: GeoJSON Natural Earth (admin 0, 1:50m) с полями ISO_A2 / ISO_A2_EH / ADM0_A3.
Результат: assets/json/countries.geo.json, где у каждой страны остаётся одно поле `code`
(двухбуквенный ISO-код в нижнем регистре), мелкие острова убраны, контуры упрощены.

Запуск:
    python tools/build-geojson.py путь/к/countries.geo.json assets/json/countries.geo.json
"""
import json
import sys

# Территории без собственного ISO-кода, которые в игре относятся к другой стране.
ADM3_FIXES = {
    'FRA': 'fr', 'NOR': 'no', 'PRT': 'pt',
    'SOL': 'so',   # Сомалиленд → Сомали
    'CYN': 'cy',   # Северный Кипр → Кипр
    'KOS': 'xk',
}

TOLERANCE = 0.02        # градусы (~2 км): точность упрощения контуров
MIN_ISLAND_AREA = 0.5   # кв. градусы: острова меньше убираются (кроме крупнейшего полигона страны)
DECIMALS = 3


def iso_code(props):
    for key in ('ISO_A2', 'ISO_A2_EH'):
        code = props.get(key)
        if code and code != '-99':
            return code.lower()
    return ADM3_FIXES.get(props.get('ADM0_A3'))


def bbox_area(ring):
    xs = [p[0] for p in ring]
    ys = [p[1] for p in ring]
    return (max(xs) - min(xs)) * (max(ys) - min(ys))


def perp_dist(p, a, b):
    (x, y), (x1, y1), (x2, y2) = p, a, b
    dx, dy = x2 - x1, y2 - y1
    if dx == 0 and dy == 0:
        return ((x - x1) ** 2 + (y - y1) ** 2) ** 0.5
    t = max(0.0, min(1.0, ((x - x1) * dx + (y - y1) * dy) / (dx * dx + dy * dy)))
    return ((x - x1 - t * dx) ** 2 + (y - y1 - t * dy) ** 2) ** 0.5


def rdp(points, eps):
    """Алгоритм Дугласа–Пекера (итеративный, без рекурсии)."""
    if len(points) < 3:
        return points
    keep = [False] * len(points)
    keep[0] = keep[-1] = True
    stack = [(0, len(points) - 1)]
    while stack:
        start, end = stack.pop()
        best, idx = 0.0, None
        for i in range(start + 1, end):
            d = perp_dist(points[i], points[start], points[end])
            if d > best:
                best, idx = d, i
        if idx is not None and best > eps:
            keep[idx] = True
            stack.append((start, idx))
            stack.append((idx, end))
    return [p for p, k in zip(points, keep) if k]


def simplify_ring(ring):
    simple = rdp(ring, TOLERANCE)
    if len(simple) < 4:          # слишком маленький контур — оставляем как есть
        simple = ring
    out = [[round(x, DECIMALS), round(y, DECIMALS)] for x, y in simple]
    if out[0] != out[-1]:
        out.append(out[0])
    return out


def polygons_of(geometry):
    if geometry['type'] == 'Polygon':
        return [geometry['coordinates']]
    if geometry['type'] == 'MultiPolygon':
        return geometry['coordinates']
    return []


def main(src, dst):
    with open(src, encoding='utf-8') as f:
        data = json.load(f)

    by_code = {}   # код страны → список полигонов (сливаем Сомалиленд с Сомали и т. п.)
    others = []    # территории без кода (Антарктида, Западная Сахара…) — рисуются, но не кликаются
    for feature in data['features']:
        polys = polygons_of(feature['geometry'])
        code = iso_code(feature['properties'])
        if code:
            by_code.setdefault(code, []).extend(polys)
        else:
            others.append(polys)

    def build(polys, code):
        polys = [p for p in polys if p and len(p[0]) >= 4]
        if not polys:
            return None
        largest = max(polys, key=lambda p: bbox_area(p[0]))
        kept = [p for p in polys if p is largest or bbox_area(p[0]) > MIN_ISLAND_AREA]
        coords = [[simplify_ring(ring) for ring in poly] for poly in kept]
        geometry = {'type': 'MultiPolygon', 'coordinates': coords} if len(coords) > 1 \
            else {'type': 'Polygon', 'coordinates': coords[0]}
        return {'type': 'Feature', 'properties': {'code': code} if code else {}, 'geometry': geometry}

    features = [f for f in (build(p, c) for c, p in sorted(by_code.items())) if f]
    features += [f for f in (build(p, None) for p in others) if f]

    with open(dst, 'w', encoding='utf-8') as f:
        json.dump({'type': 'FeatureCollection', 'features': features}, f, separators=(',', ':'))
    print(f'{len(features)} объектов → {dst}')


if __name__ == '__main__':
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    main(sys.argv[1], sys.argv[2])

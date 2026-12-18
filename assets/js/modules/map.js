// Карта Leaflet: границы стран, объекты «Самый-самый», подсветка ответов.
import { DIFFICULTY_CONFIG, CONTINENT_VIEWS, PALETTE } from '../data/constants.js';
import { countryByCode } from '../data/countries.js';
import { $ } from '../utils.js';

// Карта целиком своя: суша и подписи строятся из assets/json/countries.geo.json,
// который загружается один раз. Во время игры карта ничего не скачивает,
// поэтому при перелётах видна сразу.
// Точки подписей (lp) и зум, с которого подпись помещается (lz), считает tools/build-map-labels.mjs.

const FLY_DURATION = 0.8;   // секунды перелёта к стране

const BORDER_STYLE = {
    className: 'country-polygon', fillColor: PALETTE.paper, fillOpacity: 1,
    color: PALETTE.ink, weight: 0.8, opacity: 0.35
};
const HOVER_STYLE = { fillColor: PALETTE.yellow, color: PALETTE.ink, weight: 1.5, opacity: 0.9 };
const MOST_STYLE = { radius: 11, fillColor: PALETTE.orange, color: PALETTE.ink, weight: 2, opacity: 1, fillOpacity: 1 };

const CUSTOM_LABELS = [
    { name: 'ЕВРОПА', lat: 51, lng: 25, cls: 'lbl-continent' },
    { name: 'АЗИЯ', lat: 55, lng: 90, cls: 'lbl-continent' },
    { name: 'АФРИКА', lat: 15, lng: 20, cls: 'lbl-continent' },
    { name: 'СЕВЕРНАЯ\nАМЕРИКА', lat: 40, lng: -100, cls: 'lbl-continent' },
    { name: 'ЮЖНАЯ\nАМЕРИКА', lat: -15, lng: -60, cls: 'lbl-continent' },
    { name: 'АВСТРАЛИЯ', lat: -25, lng: 135, cls: 'lbl-continent' },
    { name: 'АНТАРКТИДА', lat: -75, lng: 30, cls: 'lbl-continent' },
    { name: 'АТЛАНТИЧЕСКИЙ\nОКЕАН', lat: 0, lng: -30, cls: 'lbl-ocean' },
    { name: 'ТИХИЙ ОКЕАН', lat: 0, lng: -160, cls: 'lbl-ocean' },
    { name: 'ИНДИЙСКИЙ\nОКЕАН', lat: -10, lng: 80, cls: 'lbl-ocean' },
    { name: 'СЕВЕРНЫЙ\nЛЕДОВИТЫЙ ОКЕАН', lat: 82, lng: 0, cls: 'lbl-ocean' }
];

async function fetchJson(url) {
    try {
        const res = await fetch(url);
        if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
        return await res.json();
    } catch (e) {
        console.warn('Не удалось загрузить', url, e);
        return null;
    }
}

export const MapMixin = {
    /** Создаёт карту один раз; повторные вызовы возвращают тот же промис. */
    initMap() {
        if (this._mapReady) return this._mapReady;
        this._mapReady = (async () => {
            if (typeof L === 'undefined' || !$('map')) throw new Error('Leaflet не загружен');

            const map = L.map('map', {
                zoomControl: false, attributionControl: false, center: [20, 0], zoom: 2,
                minZoom: 2, maxZoom: 8, worldCopyJump: true, maxBoundsViscosity: 1.0
            });
            this.map = map;
            this.layers = {
                labels: L.layerGroup(),  // русские подписи стран (лёгкие уровни)
                boundaries: null,
                most: null,
                countries: new Map(),   // ISO-код → слой страны
                mostById: new Map(),    // id вопроса → маркер
                highlighted: new Set()
            };
            this.addCustomLabels();
            // Слой подписей стран — над сушей, но не перехватывает клики.
            map.createPane('countryLabels').style.zIndex = 450;
            // Подписи прячутся/появляются по зуму через атрибут data-zoom и CSS.
            const syncZoom = () => { map.getContainer().dataset.zoom = Math.floor(map.getZoom()); };
            map.on('zoom', syncZoom);
            syncZoom();

            const [countries, most] = await Promise.all([
                fetchJson('assets/json/countries.geo.json'),
                fetchJson('assets/json/the_most.geo.json')
            ]);
            if (countries) this.buildBoundaries(countries);
            if (most) this.buildMostLayer(most);
        })().catch(e => {
            console.error('Ошибка карты:', e);
            this.map = null;
        });
        return this._mapReady;
    },

    buildBoundaries(data) {
        this.layers.boundaries = L.geoJSON(data, {
            style: BORDER_STYLE,
            onEachFeature: (feature, layer) => {
                const code = feature.properties?.code;
                if (!countryByCode(code)) return;
                layer.countryCode = code;
                this.layers.countries.set(code, layer);
                this.addCountryLabel(code, feature.properties);

                layer.on('mouseover', () => {
                    if (!this.isMapAnswerMode('countryByCapital') || this.layers.highlighted.has(layer)) return;
                    layer.setStyle(HOVER_STYLE);
                    layer.bringToFront();
                });
                layer.on('mouseout', () => {
                    if (this.layers.highlighted.has(layer)) return;
                    this.layers.boundaries.resetStyle(layer);
                });
                layer.on('click', (e) => {
                    if (!this.isMapAnswerMode('countryByCapital')) return;
                    L.DomEvent.stop(e);
                    this.onCountryClick(code);
                });
            }
        }).addTo(this.map);
    },

    buildMostLayer(data) {
        this.layers.most = L.geoJSON(data, {
            pointToLayer: (_feature, latlng) => L.circleMarker(latlng, MOST_STYLE),
            onEachFeature: (feature, layer) => {
                const { id, name } = feature.properties;
                layer.mostId = id;
                layer.mostName = name;
                this.layers.mostById.set(id, layer);
                layer.on('mouseover', () => { if (!this.layers.highlighted.has(layer)) layer.setRadius(16); });
                layer.on('mouseout', () => { if (!this.layers.highlighted.has(layer)) layer.setRadius(MOST_STYLE.radius); });
                layer.on('click', (e) => {
                    if (!this.isMapAnswerMode('theMost')) return;
                    L.DomEvent.stop(e);
                    this.onMostClick(id);
                });
            }
        });
    },

    /** Подпись страны по-русски в её визуальном центре. */
    addCountryLabel(code, { lp, lz }) {
        if (!lp) return;
        const div = document.createElement('div');
        div.textContent = countryByCode(code);
        L.marker(lp, {
            pane: 'countryLabels',
            interactive: false,
            keyboard: false,
            icon: L.divIcon({ className: `country-label lz-${lz}`, html: div, iconSize: [0, 0] })
        }).addTo(this.layers.labels);
    },

    addCustomLabels() {
        const group = L.layerGroup();
        for (const item of CUSTOM_LABELS) {
            const div = document.createElement('div');
            div.textContent = item.name;   // переносы строк задаёт CSS white-space: pre-line
            L.marker([item.lat, item.lng], {
                interactive: false,
                icon: L.divIcon({ className: `custom-map-label ${item.cls}`, html: div, iconSize: [200, 0], iconAnchor: [100, 0] })
            }).addTo(group);
        }
        group.addTo(this.map);
        // Надписи материков мешают при приближении — прячем их.
        this.map.on('zoomend', () => {
            const show = this.map.getZoom() <= 2.5;
            if (show && !this.map.hasLayer(group)) this.map.addLayer(group);
            if (!show && this.map.hasLayer(group)) this.map.removeLayer(group);
        });
    },

    /** true, если карта сейчас принимает ответы в указанном режиме. */
    isMapAnswerMode(mode) {
        return this.game?.mode === mode && this.round?.active && !this.round.inputBlocked && !this.round.paused;
    },

    /** Настраивает слои карты под режим и сложность новой партии. */
    prepareMapForGame(params) {
        if (!this.map) return;
        const cfg = DIFFICULTY_CONFIG[params.difficulty];
        const { boundaries, most, labels } = this.layers;

        this.map.invalidateSize();
        this.map.setView([20, 0], 2, { animate: false });

        if (cfg.showLabels) labels.addTo(this.map); else labels.remove();

        // Без подложки суша нужна всегда; в «Самом-самом» страны не кликаются (класс map-most).
        const isMost = params.mode === 'theMost';
        boundaries?.addTo(this.map);
        if (most) (isMost ? most.addTo(this.map) : most.remove());
        $('map').classList.toggle('map-most', isMost);

        // Подсказки-названия при наведении — только на лёгких уровнях.
        const tooltips = cfg.showLabels;
        for (const [code, layer] of this.layers.countries) {
            layer.unbindTooltip();
            if (tooltips && params.mode === 'countryByCapital') {
                layer.bindTooltip(countryByCode(code), { direction: 'auto', className: 'country-tooltip', sticky: true });
            }
        }
        for (const layer of this.layers.mostById.values()) {
            layer.unbindTooltip();
            if (tooltips) layer.bindTooltip(layer.mostName, { direction: 'top', offset: [0, -10] });
        }

        $('map').classList.toggle('map-passive', !['countryByCapital', 'theMost'].includes(params.mode));
        this.resetMapHighlights();
    },

    /** Подсветка страны; при zoom=true карта перелетает к ней (если разрешено сложностью). */
    highlightCountry(code, color = PALETTE.green, zoom = true) {
        const layer = this.layers?.countries.get(code);
        if (!layer || !this.map) return;
        layer.setStyle({ weight: 2, color: PALETTE.ink, opacity: 1, fillColor: color, fillOpacity: 1 });
        layer.bringToFront();
        this.layers.highlighted.add(layer);

        if (zoom && DIFFICULTY_CONFIG[this.game?.difficulty]?.zoom !== false) {
            const bounds = layer.getBounds();
            if (bounds.isValid()) {
                try {
                    this.moveToBounds(bounds);
                } catch (e) {
                    console.warn('flyToBounds:', e);
                }
            }
        }
    },

    /**
     * Плавно показывает область. Если она уже на экране и масштаб почти тот же —
     * только сдвиг/приближение без «отлёта» назад; иначе короткий перелёт.
     */
    moveToBounds(bounds) {
        const map = this.map;
        const padding = L.point(50, 50);
        const zoom = Math.min(5, map.getBoundsZoom(bounds, false, padding));
        const near = map.getBounds().contains(bounds) && Math.abs(map.getZoom() - zoom) <= 1;
        if (near) map.fitBounds(bounds, { padding, maxZoom: 5, animate: true, duration: 0.5 });
        else map.flyToBounds(bounds, { padding, maxZoom: 5, duration: FLY_DURATION });
    },

    flyToPoint(latlng, zoom) {
        if (!this.map) return;
        const near = this.map.getBounds().contains(latlng) && Math.abs(this.map.getZoom() - zoom) <= 1;
        if (near) this.map.setView(latlng, zoom, { animate: true, duration: 0.5 });
        else this.map.flyTo(latlng, zoom, { duration: FLY_DURATION });
    },

    highlightMost(id, color) {
        const layer = this.layers?.mostById.get(id);
        if (!layer) return null;
        layer.setStyle({ fillColor: color, radius: 18 });
        layer.bringToFront();
        this.layers.highlighted.add(layer);
        return layer;
    },

    flyToContinent(continent) {
        const view = CONTINENT_VIEWS[continent];
        if (view) this.flyToPoint(view.center, view.zoom);
    },

    resetMapHighlights() {
        if (!this.layers) return;
        this.layers.boundaries?.resetStyle();
        for (const layer of this.layers.mostById.values()) layer.setStyle(MOST_STYLE);
        this.layers.highlighted.clear();
    }
};

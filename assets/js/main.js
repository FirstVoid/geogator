// Точка входа. Модули выполняются после разбора HTML, поэтому DOM уже готов.
import { GeoGator } from './app.js';
import { APP_VERSION } from './data/constants.js';

console.log(`%c🌍 Юный Навигатор v${APP_VERSION}`, 'font-size:14px;font-weight:bold;color:#D22B27;');

const app = new GeoGator();
window.geoGator = app;
app.init().catch(e => console.error('Ошибка запуска:', e));

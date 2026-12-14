// Minta panel-projekt a panel-firmware PC-s megjelenítési tesztjéhez (tests/panel_ui): minden HMI-objektum, minden kinézet.
// Futtatás: node tests/panel_ui/make_project.js kimenet.json
const T = require('../../app/src/core.js');
const sol = T.toSolution(T.createProject());
const plc = sol.devices[0];
plc.tags.push(
  { name: 'Motor_Start', type: 'Bool', addr: '%M10.0' }, { name: 'Motor_Fut', type: 'Bool', addr: '%M10.1' },
  { name: 'Riasztas', type: 'Bool', addr: '%M10.2' }, { name: 'Homerseklet', type: 'Real', addr: '%MD20' },
  { name: 'Alapjel', type: 'Int', addr: '%MW30' }, { name: 'Szint', type: 'Int', addr: '%MW32' },
  { name: 'Kesleltetes', type: 'Time', addr: '%MD40' }, { name: 'Szivattyu', type: 'Bool', addr: '%M10.3' });
let id = 0;
const o = (type, x, y, w, h, extra) => Object.assign({ id: 'o' + id++, type, x, y, w, h }, extra);
const looks = ['flat', 'classic', 'glossy', 'modern', 'dark'];
const sc = (name, look, k) => ({
  id: 's' + k, name, bg: look === 'dark' ? '#1b232c' : '#f4f6f8',
  objects: [
    o('rect', 10, 60, 380, 410, { fill: look === 'dark' ? '#232d38' : '#eef2f6', stroke: '#9aa7b4', radius: 8 }),
    o('text', 20, 10, 500, 40, { text: 'Kinézet: ' + name, size: 28, bold: true, color: look === 'dark' ? '#e8edf3' : '#1d2733' }),
    o('button', 30, 80, 150, 60, { tag: '"Motor_Start"', fb: '"Motor_Fut"', text: 'Start', onText: 'Fut', mode: 'push', color: '#2f6fde', onColor: '#1f9d55', look }),
    o('button', 200, 80, 150, 60, { tag: '"Szivattyu"', text: 'Szivattyú', mode: 'toggle', color: '#56606b', onColor: '#1f9d55', look }),
    o('lamp', 40, 170, 64, 64, { tag: '"Motor_Fut"', text: 'M', on: '#2ecc71', off: '#56606b', look }),
    o('lamp', 130, 170, 64, 64, { tag: '"Riasztas"', on: '#e74c3c', off: '#56606b', shape: 'square', blink: '2', look }),
    o('lamp', 220, 170, 64, 64, { tag: '"Szivattyu"', on: '#f1c40f', off: '#56606b', look }),
    o('value', 30, 260, 170, 56, { tag: '"Homerseklet"', label: 'Hőmérséklet', unit: '°C', dec: 1, size: 22, look }),
    o('input', 210, 260, 170, 56, { tag: '"Alapjel"', label: 'Alapjel', unit: '°C', min: 0, max: 90, look }),
    o('value', 30, 330, 170, 48, { tag: '"Kesleltetes"', label: 'Késleltetés', look, align: 'center' }),
    o('value', 210, 330, 170, 48, { tag: '"Motor_Fut"', label: 'Motor', onText: 'FUT', offText: 'ÁLL', look }),
    o('bar', 30, 400, 340, 36, { tag: '"Szint"', min: 0, max: 100, color: '#2f6fde', showValue: true, unit: '%', look }),
    o('bar', 420, 70, 50, 300, { tag: '"Szint"', min: 0, max: 100, color: '#16a085', vertical: true, showValue: true, unit: '%', look }),
    o('slider', 500, 90, 280, 44, { tag: '"Alapjel"', min: 0, max: 90, step: 1, look }),
    o('text', 500, 150, 290, 90, { text: 'Árvíztűrő tükörfúrógép – ŐŰ őű áé', size: 18, color: look === 'dark' ? '#c9d3dd' : '#1d2733' }),
    o('nav', 500, 400, 140, 56, { text: 'Előző', target: 's' + ((k + 4) % 5), color: '#56606b', look }),
    o('nav', 650, 400, 140, 56, { text: 'Következő', target: 's' + ((k + 1) % 5), color: '#56606b', look }),
  ],
});
const pn = T.createPanel(sol, 'tpanel7');
pn.master = plc.id;
// a panel saját HMI-je (Studio 0.5.13) – a PLC webes HMI-jétől független
pn.hmi = { size: '800x480', look: 'flat', screens: looks.map((l, k) => sc(['Egyszerű', 'Klasszikus 3D', 'Fényes', 'Modern', 'Sötét ipari'][k], l, k)), start: 's0' };
sol.devices.push(pn);
const r = T.compilePanel(sol, pn);
if (!r.ok) { console.error(r.errors); process.exit(1); }
require('fs').writeFileSync(process.argv[2] || 'project.json', r.json);
console.log('tags', r.project.tags.map((t) => t.name + ':' + t.type + '@' + t.reg).join(' '));

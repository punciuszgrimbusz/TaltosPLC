// Gyakorlófal – a kis szoba levegője: hőmérséklet, páratartalom, olajradiátor, párásító, szellőztető. Megjelenítés nélkül, Node-ban is fut.
export const ROOM = [
  { key: 't0', label: 'Hőmérséklet fűtés nélkül', min: 5, max: 25, step: 1, def: 10, unit: '°C' },
  { key: 'rh0', label: 'Páratartalom párásítás nélkül', min: 20, max: 60, step: 5, def: 35, unit: '%' },
  { key: 'speed', label: 'A szoba órája gyorsabb', min: 1, max: 60, step: 1, def: 20, unit: '×' },
];
// v: 2 = Gyár 0.11.0; a 0.10.0-s falak változatlanul hagyott 16 °C-a az új alapérték lesz
export const roomParams = (r) => { if (r && !r.v && +r.t0 === 16) r = Object.assign({}, r, { t0: 10 }); return Object.assign(Object.fromEntries(ROOM.map((d) => { const v = r && r[d.key], n = v === null || v === '' || !Number.isFinite(+v) ? d.def : +v; return [d.key, Math.min(d.max, Math.max(d.min, Math.round(n / d.step) * d.step))]; })), { v: 2 }); };
// ennyi vízgőz fér a levegőbe (g/m³)
export const sat = (t) => 1324.4 * Math.exp(17.62 * t / (243.12 + t)) / (273.15 + t);
const VOL = 30, CROOM = 3e5, LOSS = 60, FRESH = 1 / 3600, AIR = 1206;        // m³; J/K (levegő, falak, bútor); W/K; légcsere 1/s; a levegő hőtárolása J/(m³K)
const COIL = 1e4, FIN = 30, HOT = 50;                              // az olajtöltet hőtárolása (J/K), hőleadása (W/K), és ennyivel melegebb az olaj a szobánál névleges teljesítményen
export class Room {
  constructor(p) { this.reset(p); }
  reset(p) { this.t = this.oil = p.t0; this.w = this.w0(p); }
  w0(p) { return sat(p.t0) * p.rh0 / 100; }
  get rh() { return Math.min(100, this.w / sat(this.t) * 100); }
  // heat: a radiátor villamos teljesítménye (W), mist: a párásító teljesítménye (g/h), vent: a szellőztető légárama (m³/h) – ugyanolyan levegőt hoz be, amilyenre a szoba magától is visszaáll
  // rated: a radiátor névleges teljesítménye – az erősebbnek nagyobb a felülete, így az olaja nem forróbb
  step(dt, p, heat, mist, vent = 0, rated = 0) {
    const s = dt * p.speed, air = vent / 3600, fin = Math.max(FIN, rated / HOT) * (this.oil - this.t);       // a forró olaj kikapcsolás után is fűt: ettől lendül túl a hőmérséklet
    this.oil += (heat - fin) / COIL * s; this.t += (fin - (LOSS + air * AIR) * (this.t - p.t0)) / CROOM * s;
    this.w += (mist / 3600 / VOL - (FRESH + air / VOL) * (this.w - this.w0(p))) * s; this.w = Math.min(this.w, sat(this.t));      // telítve lecsapódik
  }
}

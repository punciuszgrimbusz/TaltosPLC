// Gyakorlófal – a kis szoba levegője: hőmérséklet, páratartalom, olajradiátor, párásító. Megjelenítés nélkül, Node-ban is fut.
export const ROOM = [
  { key: 't0', label: 'Hőmérséklet fűtés nélkül', min: 5, max: 25, step: 1, def: 16, unit: '°C' },
  { key: 'rh0', label: 'Páratartalom párásítás nélkül', min: 20, max: 60, step: 5, def: 35, unit: '%' },
  { key: 'speed', label: 'A szoba órája gyorsabb', min: 1, max: 60, step: 1, def: 20, unit: '×' },
];
export const roomParams = (r) => Object.fromEntries(ROOM.map((d) => { const v = r && r[d.key], n = v === null || v === '' || !Number.isFinite(+v) ? d.def : +v; return [d.key, Math.min(d.max, Math.max(d.min, Math.round(n / d.step) * d.step))]; }));
// ennyi vízgőz fér a levegőbe (g/m³)
export const sat = (t) => 1324.4 * Math.exp(17.62 * t / (243.12 + t)) / (273.15 + t);
const VOL = 30, CROOM = 3e5, LOSS = 45, FRESH = 0.5 / 3600;        // m³; J/K (levegő, falak, bútor); W/K; légcsere 1/s
const COIL = 1e4, FIN = 30;                                        // az olajtöltet hőtárolása (J/K) és hőleadása (W/K)
export class Room {
  constructor(p) { this.reset(p); }
  reset(p) { this.t = this.oil = p.t0; this.w = this.w0(p); }
  w0(p) { return sat(p.t0) * p.rh0 / 100; }
  get rh() { return Math.min(100, this.w / sat(this.t) * 100); }
  // heat: a radiátor villamos teljesítménye (W), mist: a párásító teljesítménye (g/h)
  step(dt, p, heat, mist) {
    const s = dt * p.speed, fin = FIN * (this.oil - this.t);       // a forró olaj kikapcsolás után is fűt: ettől lendül túl a hőmérséklet
    this.oil += (heat - fin) / COIL * s; this.t += (fin - LOSS * (this.t - p.t0)) / CROOM * s;
    this.w += (mist / 3600 / VOL - FRESH * (this.w - this.w0(p))) * s; this.w = Math.min(this.w, sat(this.t));      // telítve lecsapódik
  }
}

// A beépített PLC a gyakorlófalon: csak bekötött táp mellett fut, a táp megjelenésekor indul
import { SoftPlc } from '../plc.js';
export class WallPlc extends SoftPlc {
  power(on, ms) { if (on && !this.pw) this.run(ms); else if (!on && this.pw) this.stop(); this.pw = on; }
  load(sol, id) { super.load(sol, id); this.pw = false; return this; }
}

/*
 * TaltosPLC Studio - mag (core)
 * Adatmodell, operandus-értelmező, utasításkatalógus, fordító (LAD/FBD -> bájtkód),
 * virtuális gép (szimulátor) és programkép-formátum.
 *
 * A firmware (firmware/TaltosPLC_Runtime/tplc_vm.h) UGYANEZT a bájtkódot hajtja végre.
 * Ha itt valamit módosítasz az utasításkészleten, ott is módosítani kell!
 *
 * Licenc: MIT
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.TPLC = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const VERSION = '0.34.0';

  // ------------------------------------------------------------------
  // Memóriaterületek és adattípusok
  // ------------------------------------------------------------------
  // I/Q/M: folyamatkép és jelzőbitek, X: rejtett példánymemória (OB/FC időzítők, élbitek),
  // D: adatblokkok (globális és példány-DB-k), L: lokális (Temp) verem, DI: az aktuális FB példány-DB-je
  const AREA = { I: 0, Q: 1, M: 2, X: 3, K: 4, T: 5, D: 6, L: 7, DI: 8, NONE: 15 };
  const AREA_SIZE = { 0: 64, 1: 64, 2: 1024, 3: 2048, 6: 8192, 7: 2048 };
  const AREA_LETTER = { 0: 'I', 1: 'Q', 2: 'M', 3: 'X' };
  const MAX_TRACE = 1024;
  const MAX_IMAGE = 16384;
  // szimulált CPU (Táltos SIM, 0.18.0): nem fut lapon, ezért a programkép felső határa a formátumé (16 bites hosszak)
  const MAX_IMAGE_SIM = 65535, MAX_TRACE_SIM = 16384;

  // Adattípusok. 1..8: az eredeti készlet; 9..13 (Studio 0.12.0, fw 0.10.0 – TIA V20): SInt, USInt, UInt, UDInt, LReal.
  // A VM-ben a típuskód 4 bites (operandus alsó fele, doboz dt-bájtja). A Char, Date és Time_Of_Day csak a fordítóban
  // külön típus (16..18): a VM-ben USInt / UInt / UDInt (VM_TYPE), mint az S7-ben (Date = napok 1990-01-01 óta,
  // TOD = ms éjféltől). A 14 (String) és a 15 a későbbi bővítésé.
  const T = { BOOL: 1, BYTE: 2, WORD: 3, DWORD: 4, INT: 5, DINT: 6, REAL: 7, TIME: 8, SINT: 9, USINT: 10, UINT: 11, UDINT: 12, LREAL: 13, STRING: 14, CHAR: 16, DATE: 17, TOD: 18, STRUCT: 20 };
  const TYPE_BY_NAME = { Bool: 1, Byte: 2, Word: 3, DWord: 4, Int: 5, DInt: 6, Real: 7, Time: 8, SInt: 9, USInt: 10, UInt: 11, UDInt: 12, LReal: 13, String: 14, Char: 16, Date: 17, Time_Of_Day: 18, TOD: 18,
    HW_IO: 11 };   // hardverazonosító (rendszer-adattípus, UInt-ként tárolva; Studio 0.23.0)
  const TYPE_NAME = { 1: 'Bool', 2: 'Byte', 3: 'Word', 4: 'DWord', 5: 'Int', 6: 'DInt', 7: 'Real', 8: 'Time', 9: 'SInt', 10: 'USInt', 11: 'UInt', 12: 'UDInt', 13: 'LReal', 14: 'String', 16: 'Char', 17: 'Date', 18: 'Time_Of_Day', 20: 'Struct' };
  const TYPE_SIZE = { 1: 0, 2: 1, 3: 2, 4: 4, 5: 2, 6: 4, 7: 4, 8: 4, 9: 1, 10: 1, 11: 2, 12: 4, 13: 8, 14: 0, 16: 1, 17: 2, 18: 4, 20: 0 };
  const VM_TYPE = { 16: 10, 17: 11, 18: 12 };
  const vmT = (t) => VM_TYPE[t] || t;
  const TYPE_RANGE = {
    2: [0, 255], 3: [0, 65535], 4: [0, 4294967295],
    5: [-32768, 32767], 6: [-2147483648, 2147483647], 8: [-2147483648, 2147483647],
    9: [-128, 127], 10: [0, 255], 11: [0, 65535], 12: [0, 4294967295],
    16: [0, 255], 17: [0, 65378], 18: [0, 86399999],
  };
  const isIntType = (t) => t === T.INT || t === T.DINT || t === T.TIME || t === T.SINT || t === T.USINT || t === T.UINT || t === T.UDINT;
  const isInteger = (t) => t === T.INT || t === T.DINT || t === T.SINT || t === T.USINT || t === T.UINT || t === T.UDINT;
  const isRealT = (t) => t === T.REAL || t === T.LREAL;
  const isBitString = (t) => t === T.BYTE || t === T.WORD || t === T.DWORD;
  // a 0.10.0-s firmware-t igénylő VM-típusok (9..13)
  const isNewVmType = (t) => { const v = vmT(t); return v >= 9 && v <= 13; };
  // egész típusok (a dobozok típuslistáihoz)
  const INTS = ['SInt', 'Int', 'DInt', 'USInt', 'UInt', 'UDInt'];
  const NUMS = INTS.concat(['Real', 'LReal']);

  // ------------------------------------------------------------------
  // Opkódok (a firmware-ben azonos értékek!)
  // ------------------------------------------------------------------
  const OP = {
    END: 0x00, PUSH1: 0x01, PUSH0: 0x02, DUP: 0x03, DROP: 0x04, SWAP: 0x05,
    AND: 0x06, OR: 0x07, NOT: 0x08, ORU: 0x09, CLR: 0x0A,
    CT_NO: 0x10, CT_NC: 0x11, CT_P: 0x12, CT_N: 0x13,
    COIL: 0x20, COILN: 0x21, SET: 0x22, RST: 0x23, PCOIL: 0x24, NCOIL: 0x25,
    SET_BF: 0x26, RESET_BF: 0x27,
    TRACE: 0x30,
    BOX: 0x40,
    JMP: 0x50, JMPN: 0x51, RET: 0x52,
    CALL: 0x60,
    SYSB: 0x70,   // rendszer- és órajel-memória frissítése (OB1/OB100 elején): sysBájt u16, órajelBájt u16 (0xFFFF = nincs)
    // tömbelem változó indexszel (0.5.9, fw 0.4.1): rés u8, terület u8, eltolás u16, bit u8, lépés (bit) u8, lo i16, hi i16, index (5 bájt)
    // → a következő utasítás 9+rés területű operandusa erre a címre mutat. Tartományon kívüli index (S7-1200-szerűen a CPU
    // RUN-ban marad): az elem olvasása 0, írása elmarad, a doboz ENO-ja 0; számláló + utolsó index (diagnosztika)
    IDX: 0x71,
  };
  const IDX_SLOTS = 4;
  // Órajel-memória bitjei (TIA): 10 Hz, 5 Hz, 2,5 Hz, 2 Hz, 1,25 Hz, 1 Hz, 0,625 Hz, 0,5 Hz – periódus ms-ban, 50% kitöltés
  const CLOCK_PERIODS = [100, 200, 400, 500, 800, 1000, 1600, 2000];
  const SYS_BITS = [['FirstScan', 'Első ciklus (OB1 első lefutása után 0)'], ['DiagStatusUpdate', 'Diagnosztikai állapot változott (első ciklusban 1)'], ['AlwaysTRUE', 'Mindig 1'], ['AlwaysFALSE', 'Mindig 0']];
  const CLOCK_BITS = ['Clock_10Hz', 'Clock_5Hz', 'Clock_2.5Hz', 'Clock_2Hz', 'Clock_1.25Hz', 'Clock_1Hz', 'Clock_0.625Hz', 'Clock_0.5Hz'];
  const ELEM_TYPES = ['Bool', 'Byte', 'Word', 'DWord', 'SInt', 'Int', 'DInt', 'USInt', 'UInt', 'UDInt', 'Real', 'LReal', 'Time', 'Char', 'Date', 'Time_Of_Day', 'String'];
  const MAX_CALL_DEPTH = 16;

  // ------------------------------------------------------------------
  // Doboz-utasítások (TIA Portal V20 "Alapvető utasítások" nevekkel)
  //  flowIn: a bal oldali áramút bemenete; flowOut: jobb oldali kimenet
  //  in/out: további lábak. t: 'dt' = a doboz adattípusa, 'dt2' = második típus
  // ------------------------------------------------------------------
  const P = (n, t, extra) => Object.assign({ n, t }, extra || {});
  const BOX = {
    SR: { id: 1, title: 'SR', flowIn: 'S', flowOut: 'Q', top: P('OP', 'Bool'), in: [P('R1', 'Bool')], out: [], desc: 'Set/reset flip-flop (reset domináns)' },
    RS: { id: 2, title: 'RS', flowIn: 'R', flowOut: 'Q', top: P('OP', 'Bool'), in: [P('S1', 'Bool')], out: [], desc: 'Reset/set flip-flop (set domináns)' },
    R_TRIG: { id: 3, title: 'R_TRIG', flowIn: 'CLK', flowOut: 'Q', inst: 4, instPrefix: 'R_TRIG_DB', in: [], out: [], desc: 'Felfutó él érzékelése (IEC)' },
    F_TRIG: { id: 4, title: 'F_TRIG', flowIn: 'CLK', flowOut: 'Q', inst: 4, instPrefix: 'F_TRIG_DB', in: [], out: [], desc: 'Lefutó él érzékelése (IEC)' },
    P_TRIG: { id: 5, title: 'P_TRIG', flowIn: 'CLK', flowOut: 'Q', bottom: P('M_BIT', 'Bool'), in: [], out: [], desc: 'Eredmény (RLO) felfutó éle' },
    N_TRIG: { id: 6, title: 'N_TRIG', flowIn: 'CLK', flowOut: 'Q', bottom: P('M_BIT', 'Bool'), in: [], out: [], desc: 'Eredmény (RLO) lefutó éle' },

    TP: { id: 10, title: 'TP', sub: 'Time', flowIn: 'IN', flowOut: 'Q', inst: 16, instPrefix: 'IEC_Timer_', in: [P('PT', 'Time')], out: [P('ET', 'Time', { opt: true })], desc: 'Impulzus időzítő' },
    TON: { id: 11, title: 'TON', sub: 'Time', flowIn: 'IN', flowOut: 'Q', inst: 16, instPrefix: 'IEC_Timer_', in: [P('PT', 'Time')], out: [P('ET', 'Time', { opt: true })], desc: 'Bekapcsolás-késleltetés' },
    TOF: { id: 12, title: 'TOF', sub: 'Time', flowIn: 'IN', flowOut: 'Q', inst: 16, instPrefix: 'IEC_Timer_', in: [P('PT', 'Time')], out: [P('ET', 'Time', { opt: true })], desc: 'Kikapcsolás-késleltetés' },
    TONR: { id: 13, title: 'TONR', sub: 'Time', flowIn: 'IN', flowOut: 'Q', inst: 16, instPrefix: 'IEC_Timer_', in: [P('R', 'Bool'), P('PT', 'Time')], out: [P('ET', 'Time', { opt: true })], desc: 'Tároló bekapcsolás-késleltetés' },

    CTU: { id: 20, title: 'CTU', dtypes: ['SInt', 'Int', 'DInt', 'USInt', 'UInt', 'UDInt'], dt: 'Int', flowIn: 'CU', flowOut: 'Q', inst: 8, instPrefix: 'IEC_Counter_', in: [P('R', 'Bool'), P('PV', 'dt')], out: [P('CV', 'dt', { opt: true })], desc: 'Felfelé számláló' },
    CTD: { id: 21, title: 'CTD', dtypes: ['SInt', 'Int', 'DInt', 'USInt', 'UInt', 'UDInt'], dt: 'Int', flowIn: 'CD', flowOut: 'Q', inst: 8, instPrefix: 'IEC_Counter_', in: [P('LD', 'Bool'), P('PV', 'dt')], out: [P('CV', 'dt', { opt: true })], desc: 'Lefelé számláló' },
    CTUD: { id: 22, title: 'CTUD', dtypes: ['SInt', 'Int', 'DInt', 'USInt', 'UInt', 'UDInt'], dt: 'Int', flowIn: 'CU', flowOut: 'QU', inst: 8, instPrefix: 'IEC_Counter_', in: [P('CD', 'Bool'), P('R', 'Bool'), P('LD', 'Bool'), P('PV', 'dt')], out: [P('QD', 'Bool', { opt: true }), P('CV', 'dt', { opt: true })], desc: 'Fel-le számláló' },

    CMP_EQ: { id: 30, title: '==', cmp: true, dtypes: ['SInt', 'Int', 'DInt', 'USInt', 'UInt', 'UDInt', 'Real', 'LReal', 'Time', 'Byte', 'Word', 'DWord', 'Char', 'Date', 'Time_Of_Day', 'String', 'DTL'], dt: 'Int', in: [P('IN1', 'dt'), P('IN2', 'dt')], out: [], desc: 'Egyenlő' },
    CMP_NE: { id: 31, title: '<>', cmp: true, dtypes: ['SInt', 'Int', 'DInt', 'USInt', 'UInt', 'UDInt', 'Real', 'LReal', 'Time', 'Byte', 'Word', 'DWord', 'Char', 'Date', 'Time_Of_Day', 'String', 'DTL'], dt: 'Int', in: [P('IN1', 'dt'), P('IN2', 'dt')], out: [], desc: 'Nem egyenlő' },
    CMP_GE: { id: 32, title: '>=', cmp: true, dtypes: ['SInt', 'Int', 'DInt', 'USInt', 'UInt', 'UDInt', 'Real', 'LReal', 'Time', 'Byte', 'Word', 'DWord', 'Char', 'Date', 'Time_Of_Day', 'String', 'DTL'], dt: 'Int', in: [P('IN1', 'dt'), P('IN2', 'dt')], out: [], desc: 'Nagyobb vagy egyenlő' },
    CMP_LE: { id: 33, title: '<=', cmp: true, dtypes: ['SInt', 'Int', 'DInt', 'USInt', 'UInt', 'UDInt', 'Real', 'LReal', 'Time', 'Byte', 'Word', 'DWord', 'Char', 'Date', 'Time_Of_Day', 'String', 'DTL'], dt: 'Int', in: [P('IN1', 'dt'), P('IN2', 'dt')], out: [], desc: 'Kisebb vagy egyenlő' },
    CMP_GT: { id: 34, title: '>', cmp: true, dtypes: ['SInt', 'Int', 'DInt', 'USInt', 'UInt', 'UDInt', 'Real', 'LReal', 'Time', 'Byte', 'Word', 'DWord', 'Char', 'Date', 'Time_Of_Day', 'String', 'DTL'], dt: 'Int', in: [P('IN1', 'dt'), P('IN2', 'dt')], out: [], desc: 'Nagyobb' },
    CMP_LT: { id: 35, title: '<', cmp: true, dtypes: ['SInt', 'Int', 'DInt', 'USInt', 'UInt', 'UDInt', 'Real', 'LReal', 'Time', 'Byte', 'Word', 'DWord', 'Char', 'Date', 'Time_Of_Day', 'String', 'DTL'], dt: 'Int', in: [P('IN1', 'dt'), P('IN2', 'dt')], out: [], desc: 'Kisebb' },
    IN_RANGE: { id: 36, title: 'IN_RANGE', dtypes: ['SInt', 'Int', 'DInt', 'USInt', 'UInt', 'UDInt', 'Real', 'LReal'], dt: 'Int', flowIn: '', flowOut: '', in: [P('MIN', 'dt'), P('VAL', 'dt'), P('MAX', 'dt')], out: [], desc: 'Érték tartományon belül' },
    OUT_RANGE: { id: 37, title: 'OUT_RANGE', dtypes: ['SInt', 'Int', 'DInt', 'USInt', 'UInt', 'UDInt', 'Real', 'LReal'], dt: 'Int', flowIn: '', flowOut: '', in: [P('MIN', 'dt'), P('VAL', 'dt'), P('MAX', 'dt')], out: [], desc: 'Érték tartományon kívül' },

    ADD: { id: 40, title: 'ADD', en: true, dtypes: ['SInt', 'Int', 'DInt', 'USInt', 'UInt', 'UDInt', 'Real', 'LReal'], dt: 'Int', varPins: { min: 2, max: 16, def: 2, what: 'Bemenetek száma', seq: [['IN', 1]], unit: 'bemenet' }, in: [P('IN1', 'dt'), P('IN2', 'dt')], out: [P('OUT', 'dt')], desc: 'Összeadás' },
    SUB: { id: 41, title: 'SUB', en: true, dtypes: ['SInt', 'Int', 'DInt', 'USInt', 'UInt', 'UDInt', 'Real', 'LReal'], dt: 'Int', in: [P('IN1', 'dt'), P('IN2', 'dt')], out: [P('OUT', 'dt')], desc: 'Kivonás' },
    MUL: { id: 42, title: 'MUL', en: true, dtypes: ['SInt', 'Int', 'DInt', 'USInt', 'UInt', 'UDInt', 'Real', 'LReal'], dt: 'Int', varPins: { min: 2, max: 16, def: 2, what: 'Bemenetek száma', seq: [['IN', 1]], unit: 'bemenet' }, in: [P('IN1', 'dt'), P('IN2', 'dt')], out: [P('OUT', 'dt')], desc: 'Szorzás' },
    DIV: { id: 43, title: 'DIV', en: true, dtypes: ['SInt', 'Int', 'DInt', 'USInt', 'UInt', 'UDInt', 'Real', 'LReal'], dt: 'Int', in: [P('IN1', 'dt'), P('IN2', 'dt')], out: [P('OUT', 'dt')], desc: 'Osztás' },
    MOD: { id: 44, title: 'MOD', en: true, dtypes: ['SInt', 'Int', 'DInt', 'USInt', 'UInt', 'UDInt'], dt: 'Int', in: [P('IN1', 'dt'), P('IN2', 'dt')], out: [P('OUT', 'dt')], desc: 'Osztási maradék' },
    NEG: { id: 45, title: 'NEG', en: true, dtypes: ['SInt', 'Int', 'DInt', 'Real', 'LReal'], dt: 'Int', in: [P('IN', 'dt')], out: [P('OUT', 'dt')], desc: 'Előjelváltás' },
    ABS: { id: 46, title: 'ABS', en: true, dtypes: ['SInt', 'Int', 'DInt', 'Real', 'LReal'], dt: 'Int', in: [P('IN', 'dt')], out: [P('OUT', 'dt')], desc: 'Abszolút érték' },
    INC: { id: 47, title: 'INC', en: true, dtypes: ['SInt', 'Int', 'DInt', 'USInt', 'UInt', 'UDInt'], dt: 'Int', in: [], out: [P('IN/OUT', 'dt', { inout: true })], desc: 'Növelés eggyel' },
    DEC: { id: 48, title: 'DEC', en: true, dtypes: ['SInt', 'Int', 'DInt', 'USInt', 'UInt', 'UDInt'], dt: 'Int', in: [], out: [P('IN/OUT', 'dt', { inout: true })], desc: 'Csökkentés eggyel' },
    MIN: { id: 49, title: 'MIN', en: true, dtypes: ['SInt', 'Int', 'DInt', 'USInt', 'UInt', 'UDInt', 'Real', 'LReal'], dt: 'Int', varPins: { min: 2, max: 16, def: 2, what: 'Bemenetek száma', seq: [['IN', 1]], unit: 'bemenet' }, in: [P('IN1', 'dt'), P('IN2', 'dt')], out: [P('OUT', 'dt')], desc: 'Minimum' },
    MAX: { id: 50, title: 'MAX', en: true, dtypes: ['SInt', 'Int', 'DInt', 'USInt', 'UInt', 'UDInt', 'Real', 'LReal'], dt: 'Int', varPins: { min: 2, max: 16, def: 2, what: 'Bemenetek száma', seq: [['IN', 1]], unit: 'bemenet' }, in: [P('IN1', 'dt'), P('IN2', 'dt')], out: [P('OUT', 'dt')], desc: 'Maximum' },
    LIMIT: { id: 51, title: 'LIMIT', en: true, dtypes: ['SInt', 'Int', 'DInt', 'USInt', 'UInt', 'UDInt', 'Real', 'LReal'], dt: 'Int', in: [P('MN', 'dt'), P('IN', 'dt'), P('MX', 'dt')], out: [P('OUT', 'dt')], desc: 'Határolás' },
    SQR: { id: 52, title: 'SQR', en: true, dtypes: ['Real', 'LReal'], dt: 'Real', in: [P('IN', 'dt')], out: [P('OUT', 'dt')], desc: 'Négyzet' },
    SQRT: { id: 53, title: 'SQRT', en: true, dtypes: ['Real', 'LReal'], dt: 'Real', in: [P('IN', 'dt')], out: [P('OUT', 'dt')], desc: 'Négyzetgyök' },

    MOVE: { id: 60, title: 'MOVE', en: true, dtypes: ['SInt', 'Int', 'DInt', 'USInt', 'UInt', 'UDInt', 'Real', 'LReal', 'Time', 'Byte', 'Word', 'DWord', 'Bool', 'Char', 'Date', 'Time_Of_Day'], dt: 'Int', varPins: { min: 1, max: 16, def: 1, what: 'Kimenetek száma', seq: [['OUT', 1]], unit: 'kimenet' }, in: [P('IN', 'dt')], out: [P('OUT1', 'dt')], desc: 'Érték másolása (több kimenetre is)' },

    CONV: { id: 70, title: 'CONV', en: true, dtypes: ['SInt', 'Int', 'DInt', 'USInt', 'UInt', 'UDInt', 'Real', 'LReal', 'Byte', 'Word', 'DWord', 'Char'], dt: 'Int', dt2types: ['SInt', 'Int', 'DInt', 'USInt', 'UInt', 'UDInt', 'Real', 'LReal', 'Byte', 'Word', 'DWord', 'Char'], dt2: 'Real', in: [P('IN', 'dt')], out: [P('OUT', 'dt2')], desc: 'Konvertálás' },
    ROUND: { id: 71, title: 'ROUND', en: true, dtypes: ['Real', 'LReal'], dt: 'Real', dt2types: ['SInt', 'Int', 'DInt', 'USInt', 'UInt', 'UDInt', 'Real', 'LReal'], dt2: 'DInt', in: [P('IN', 'dt')], out: [P('OUT', 'dt2')], desc: 'Kerekítés' },
    TRUNC: { id: 72, title: 'TRUNC', en: true, dtypes: ['Real', 'LReal'], dt: 'Real', dt2types: ['SInt', 'Int', 'DInt', 'USInt', 'UInt', 'UDInt', 'Real', 'LReal'], dt2: 'DInt', in: [P('IN', 'dt')], out: [P('OUT', 'dt2')], desc: 'Egészrész' },
    CEIL: { id: 73, title: 'CEIL', en: true, dtypes: ['Real', 'LReal'], dt: 'Real', dt2types: ['SInt', 'Int', 'DInt', 'USInt', 'UInt', 'UDInt', 'Real', 'LReal'], dt2: 'DInt', in: [P('IN', 'dt')], out: [P('OUT', 'dt2')], desc: 'Felfelé kerekítés' },
    FLOOR: { id: 74, title: 'FLOOR', en: true, dtypes: ['Real', 'LReal'], dt: 'Real', dt2types: ['SInt', 'Int', 'DInt', 'USInt', 'UInt', 'UDInt', 'Real', 'LReal'], dt2: 'DInt', in: [P('IN', 'dt')], out: [P('OUT', 'dt2')], desc: 'Lefelé kerekítés' },
    NORM_X: { id: 75, title: 'NORM_X', en: true, dtypes: ['SInt', 'Int', 'DInt', 'USInt', 'UInt', 'UDInt', 'Real'], dt: 'Int', in: [P('MIN', 'dt'), P('VALUE', 'dt'), P('MAX', 'dt')], out: [P('OUT', 'Real')], desc: 'Normálás 0..1 közé' },
    SCALE_X: { id: 76, title: 'SCALE_X', en: true, dtypes: ['SInt', 'Int', 'DInt', 'USInt', 'UInt', 'UDInt', 'Real'], dt: 'Int', in: [P('MIN', 'dt'), P('VALUE', 'Real'), P('MAX', 'dt')], out: [P('OUT', 'dt')], desc: 'Skálázás' },

    AND_W: { id: 80, title: 'AND', en: true, dtypes: ['Byte', 'Word', 'DWord'], dt: 'Word', varPins: { min: 2, max: 16, def: 2, what: 'Bemenetek száma', seq: [['IN', 1]], unit: 'bemenet' }, in: [P('IN1', 'dt'), P('IN2', 'dt')], out: [P('OUT', 'dt')], desc: 'Bitenkénti ÉS' },
    OR_W: { id: 81, title: 'OR', en: true, dtypes: ['Byte', 'Word', 'DWord'], dt: 'Word', varPins: { min: 2, max: 16, def: 2, what: 'Bemenetek száma', seq: [['IN', 1]], unit: 'bemenet' }, in: [P('IN1', 'dt'), P('IN2', 'dt')], out: [P('OUT', 'dt')], desc: 'Bitenkénti VAGY' },
    XOR_W: { id: 82, title: 'XOR', en: true, dtypes: ['Byte', 'Word', 'DWord'], dt: 'Word', varPins: { min: 2, max: 16, def: 2, what: 'Bemenetek száma', seq: [['IN', 1]], unit: 'bemenet' }, in: [P('IN1', 'dt'), P('IN2', 'dt')], out: [P('OUT', 'dt')], desc: 'Bitenkénti KIZÁRÓ VAGY' },
    INV: { id: 83, title: 'INV', en: true, dtypes: ['Byte', 'Word', 'DWord'], dt: 'Word', in: [P('IN', 'dt')], out: [P('OUT', 'dt')], desc: 'Egyes komplemens' },
    SHR: { id: 85, title: 'SHR', en: true, dtypes: ['Byte', 'Word', 'DWord'], dt: 'Word', in: [P('IN', 'dt'), P('N', 'Int')], out: [P('OUT', 'dt')], desc: 'Léptetés jobbra' },
    SHL: { id: 86, title: 'SHL', en: true, dtypes: ['Byte', 'Word', 'DWord'], dt: 'Word', in: [P('IN', 'dt'), P('N', 'Int')], out: [P('OUT', 'dt')], desc: 'Léptetés balra' },
    ROR: { id: 87, title: 'ROR', en: true, dtypes: ['Byte', 'Word', 'DWord'], dt: 'Word', in: [P('IN', 'dt'), P('N', 'Int')], out: [P('OUT', 'dt')], desc: 'Forgatás jobbra' },
    ROL: { id: 88, title: 'ROL', en: true, dtypes: ['Byte', 'Word', 'DWord'], dt: 'Word', in: [P('IN', 'dt'), P('N', 'Int')], out: [P('OUT', 'dt')], desc: 'Forgatás balra' },

    // --- Studio 0.5.8 / fw 0.4.0: az alapkészlet többi létra-utasítása ---
    EXP: { id: 90, title: 'EXP', en: true, dtypes: ['Real'], dt: 'Real', in: [P('IN', 'dt')], out: [P('OUT', 'dt')], desc: 'Exponenciális függvény (e az IN-ediken)' },
    LN: { id: 91, title: 'LN', en: true, dtypes: ['Real'], dt: 'Real', in: [P('IN', 'dt')], out: [P('OUT', 'dt')], desc: 'Természetes logaritmus' },
    SIN: { id: 92, title: 'SIN', en: true, dtypes: ['Real'], dt: 'Real', in: [P('IN', 'dt')], out: [P('OUT', 'dt')], desc: 'Szinusz (radiánban)' },
    COS: { id: 93, title: 'COS', en: true, dtypes: ['Real'], dt: 'Real', in: [P('IN', 'dt')], out: [P('OUT', 'dt')], desc: 'Koszinusz (radiánban)' },
    TAN: { id: 94, title: 'TAN', en: true, dtypes: ['Real'], dt: 'Real', in: [P('IN', 'dt')], out: [P('OUT', 'dt')], desc: 'Tangens (radiánban)' },
    ASIN: { id: 95, title: 'ASIN', en: true, dtypes: ['Real'], dt: 'Real', in: [P('IN', 'dt')], out: [P('OUT', 'dt')], desc: 'Arkusz szinusz (radiánban)' },
    ACOS: { id: 96, title: 'ACOS', en: true, dtypes: ['Real'], dt: 'Real', in: [P('IN', 'dt')], out: [P('OUT', 'dt')], desc: 'Arkusz koszinusz (radiánban)' },
    ATAN: { id: 97, title: 'ATAN', en: true, dtypes: ['Real'], dt: 'Real', in: [P('IN', 'dt')], out: [P('OUT', 'dt')], desc: 'Arkusz tangens (radiánban)' },
    FRAC: { id: 98, title: 'FRAC', en: true, dtypes: ['Real'], dt: 'Real', in: [P('IN', 'dt')], out: [P('OUT', 'dt')], desc: 'Törtrész' },
    EXPT: { id: 99, title: 'EXPT', en: true, dtypes: ['Real'], dt: 'Real', dt2types: ['Int', 'DInt', 'Real'], dt2: 'Real', dt2sep: ' ** ', in: [P('IN1', 'dt'), P('IN2', 'dt2')], out: [P('OUT', 'dt')], desc: 'Hatványozás (IN1 az IN2-ediken)' },
    CALCULATE: { id: 100, title: 'CALCULATE', en: true, dtypes: ['SInt', 'Int', 'DInt', 'USInt', 'UInt', 'UDInt', 'Real'], dt: 'Int', varPins: { min: 2, max: 16, def: 2, what: 'Bemenetek száma', seq: [['IN', 1]], unit: 'bemenet' }, in: [P('IN1', 'dt'), P('IN2', 'dt')], out: [P('OUT', 'dt')], desc: 'Képlet számítása (OUT := kifejezés)' },
    OK: { id: 101, title: 'OK', cmp: true, dtypes: ['Real'], dt: 'Real', in: [P('IN', 'dt')], out: [], desc: 'Érvényes (véges) Real-érték?' },
    NOT_OK: { id: 102, title: 'NOT_OK', cmp: true, dtypes: ['Real'], dt: 'Real', in: [P('IN', 'dt')], out: [], desc: 'Érvénytelen Real-érték (NaN vagy végtelen)?' },

    SWAP: { id: 110, title: 'SWAP', en: true, dtypes: ['Word', 'DWord'], dt: 'Word', in: [P('IN', 'dt')], out: [P('OUT', 'dt')], desc: 'Bájtsorrend megfordítása' },
    MOVE_BLK: { id: 111, title: 'MOVE_BLK', en: true, blk: true, dtypes: ['Byte', 'Word', 'DWord', 'SInt', 'Int', 'DInt', 'USInt', 'UInt', 'UDInt', 'Real', 'LReal', 'Time', 'Char', 'Date', 'Time_Of_Day'], dt: 'Int', in: [P('IN', 'dt'), P('COUNT', 'Int')], out: [P('OUT', 'dt')], desc: 'Terület másolása (COUNT elem az IN címtől az OUT címre)' },
    UMOVE_BLK: { id: 112, title: 'UMOVE_BLK', en: true, blk: true, dtypes: ['Byte', 'Word', 'DWord', 'SInt', 'Int', 'DInt', 'USInt', 'UInt', 'UDInt', 'Real', 'LReal', 'Time', 'Char', 'Date', 'Time_Of_Day'], dt: 'Int', in: [P('IN', 'dt'), P('COUNT', 'Int')], out: [P('OUT', 'dt')], desc: 'Terület másolása megszakítás nélkül' },
    FILL_BLK: { id: 113, title: 'FILL_BLK', en: true, blk: true, dtypes: ['Byte', 'Word', 'DWord', 'SInt', 'Int', 'DInt', 'USInt', 'UInt', 'UDInt', 'Real', 'LReal', 'Time', 'Char', 'Date', 'Time_Of_Day'], dt: 'Int', in: [P('IN', 'dt'), P('COUNT', 'Int')], out: [P('OUT', 'dt')], desc: 'Terület feltöltése (COUNT elem az OUT címtől)' },
    UFILL_BLK: { id: 114, title: 'UFILL_BLK', en: true, blk: true, dtypes: ['Byte', 'Word', 'DWord', 'SInt', 'Int', 'DInt', 'USInt', 'UInt', 'UDInt', 'Real', 'LReal', 'Time', 'Char', 'Date', 'Time_Of_Day'], dt: 'Int', in: [P('IN', 'dt'), P('COUNT', 'Int')], out: [P('OUT', 'dt')], desc: 'Terület feltöltése megszakítás nélkül' },

    SEL: { id: 120, title: 'SEL', en: true, dtypes: ['SInt', 'Int', 'DInt', 'USInt', 'UInt', 'UDInt', 'Real', 'LReal', 'Time', 'Byte', 'Word', 'DWord', 'Bool', 'Char', 'Date', 'Time_Of_Day'], dt: 'Int', in: [P('G', 'Bool'), P('IN0', 'dt'), P('IN1', 'dt')], out: [P('OUT', 'dt')], desc: 'Kiválasztás (G = 0 → IN0, G = 1 → IN1)' },
    MUX: { id: 121, title: 'MUX', en: true, dtypes: ['SInt', 'Int', 'DInt', 'USInt', 'UInt', 'UDInt', 'Real', 'LReal', 'Time', 'Byte', 'Word', 'DWord', 'Bool', 'Char', 'Date', 'Time_Of_Day'], dt: 'Int', varPins: { min: 2, max: 16, def: 2, what: 'Bemenetek száma', seq: [['IN', 0]], unit: 'bemenet' }, in: [P('K', 'Int'), P('IN0', 'dt'), P('IN1', 'dt'), P('ELSE', 'dt', { opt: true })], out: [P('OUT', 'dt')], desc: 'Multiplexer (a K-adik bemenet kerül a kimenetre)' },
    DEMUX: { id: 122, title: 'DEMUX', en: true, dtypes: ['SInt', 'Int', 'DInt', 'USInt', 'UInt', 'UDInt', 'Real', 'LReal', 'Time', 'Byte', 'Word', 'DWord', 'Bool', 'Char', 'Date', 'Time_Of_Day'], dt: 'Int', varPins: { min: 2, max: 16, def: 2, what: 'Kimenetek száma', seq: [['OUT', 0]], unit: 'kimenet' }, in: [P('K', 'Int'), P('IN', 'dt')], out: [P('OUT0', 'dt', { opt: true }), P('OUT1', 'dt', { opt: true }), P('ELSE', 'dt', { opt: true })], desc: 'Demultiplexer (a bemenet a K-adik kimenetre kerül)' },
    DECO: { id: 123, title: 'DECO', en: true, dtypes: ['Byte', 'Word', 'DWord'], dt: 'Word', in: [P('IN', 'Int')], out: [P('OUT', 'dt')], desc: 'Dekódolás (az OUT IN-edik bitje 1, a többi 0)' },
    ENCO: { id: 124, title: 'ENCO', en: true, dtypes: ['Byte', 'Word', 'DWord'], dt: 'Word', in: [P('IN', 'dt')], out: [P('OUT', 'Int')], desc: 'Kódolás (a legalacsonyabb 1-es bit sorszáma)' },

    RE_TRIGR: { id: 130, title: 'RE_TRIGR', en: true, in: [], out: [], desc: 'A ciklusidő-felügyelet újraindítása' },
    STP: { id: 131, title: 'STP', en: true, in: [], out: [], desc: 'A CPU STOP állapotba kapcsolása (a ciklus végén)' },
    // --- Studio 0.6.0 / fw 0.5.0: PUT/GET – távoli PLC memóriájának olvasása / írása (a kapcsolat: device.conns, ID) ---
    // GET / PUT (TIA V20 szerint, Studio 0.10.6): REQ, ID, ADDR_1..4 / RD_1..4 (SD_1..4), NDR/DONE, ERROR, STATUS – BUSY nincs
    // (a folyamatban lévő kérést a STATUS = 25 jelzi). A 142/143-as (0.6.0-s, BUSY-s, egy területes) dobozkód a régi programképeké.
    GET: { id: 142, title: 'GET', remote: true, flowIn: 'REQ', flowOut: 'NDR', inst: 8, instPrefix: 'GET_DB', varPins: { min: 1, max: 4, def: 1, what: 'Területek száma', seq: [['ADDR_', 1], ['RD_', 1]], unit: 'terület' }, in: [P('ID', 'Word'), P('ADDR_1', 'Ptr'), P('RD_1', 'Ptr')], out: [P('ERROR', 'Bool', { opt: true }), P('STATUS', 'Word', { opt: true })], desc: 'Adatok olvasása egy másik PLC memóriájából (PUT/GET-kapcsolaton, REQ felfutó élére)' },
    PUT: { id: 143, title: 'PUT', remote: true, flowIn: 'REQ', flowOut: 'DONE', inst: 8, instPrefix: 'PUT_DB', varPins: { min: 1, max: 4, def: 1, what: 'Területek száma', seq: [['ADDR_', 1], ['SD_', 1]], unit: 'terület' }, in: [P('ID', 'Word'), P('ADDR_1', 'Ptr'), P('SD_1', 'Ptr')], out: [P('ERROR', 'Bool', { opt: true }), P('STATUS', 'Word', { opt: true })], desc: 'Adatok írása egy másik PLC memóriájába (PUT/GET-kapcsolaton, REQ felfutó élére)' },
    // Szöveg (String, Studio 0.13.0 / fw 0.11.0)
    S_MOVE: { id: 146, title: 'S_MOVE', en: true, str: true, in: [P('IN', 'String')], out: [P('OUT', 'String')], desc: 'Szöveg másolása' },
    LEN: { id: 147, title: 'LEN', en: true, str: true, in: [P('IN', 'String')], out: [P('OUT', 'Int')], desc: 'Szöveg hossza' },
    CONCAT: { id: 148, title: 'CONCAT', en: true, str: true, in: [P('IN1', 'String'), P('IN2', 'String')], out: [P('OUT', 'String')], desc: 'Szövegek összefűzése' },
    LEFT: { id: 149, title: 'LEFT', en: true, str: true, in: [P('IN', 'String'), P('L', 'Int')], out: [P('OUT', 'String')], desc: 'Szöveg bal oldali L karaktere' },
    RIGHT: { id: 150, title: 'RIGHT', en: true, str: true, in: [P('IN', 'String'), P('L', 'Int')], out: [P('OUT', 'String')], desc: 'Szöveg jobb oldali L karaktere' },
    MID: { id: 151, title: 'MID', en: true, str: true, in: [P('IN', 'String'), P('L', 'Int'), P('P', 'Int')], out: [P('OUT', 'String')], desc: 'Szöveg középső része (P. karaktertől L darab)' },
    FIND: { id: 152, title: 'FIND', en: true, str: true, in: [P('IN1', 'String'), P('IN2', 'String')], out: [P('OUT', 'Int')], desc: 'Szövegrész keresése (helye 1-től, 0 = nincs)' },
    DELETE: { id: 153, title: 'DELETE', en: true, str: true, in: [P('IN', 'String'), P('L', 'Int'), P('P', 'Int')], out: [P('OUT', 'String')], desc: 'Karakterek törlése (P. karaktertől L darab)' },
    INSERT: { id: 154, title: 'INSERT', en: true, str: true, in: [P('IN1', 'String'), P('IN2', 'String'), P('P', 'Int')], out: [P('OUT', 'String')], desc: 'Szöveg beszúrása (IN2 az IN1 P. karaktere után)' },
    REPLACE: { id: 155, title: 'REPLACE', en: true, str: true, in: [P('IN1', 'String'), P('IN2', 'String'), P('L', 'Int'), P('P', 'Int')], out: [P('OUT', 'String')], desc: 'Karakterek cseréje (IN1 P. karakterétől L darab helyett IN2)' },
    S_CONV: { id: 156, title: 'S_CONV', en: true, str: true, dtypes: ['String', 'Char', 'SInt', 'Int', 'DInt', 'USInt', 'UInt', 'UDInt'], dt: 'Int', dt2types: ['String', 'Char', 'SInt', 'Int', 'DInt', 'USInt', 'UInt', 'UDInt'], dt2: 'String', in: [P('IN', 'dt')], out: [P('OUT', 'dt2')], desc: 'Szöveg és szám/karakter átalakítása' },
    // Dátum és idő (Studio 0.14.0 / fw 0.12.0): DTL = 12 bájtos beépített struktúra, Date = napok 1990-01-01 óta, TOD = ms éjféltől
    T_CONV: { id: 157, title: 'T_CONV', en: true, tm: true, dtypes: ['Time', 'DInt', 'Int', 'UDInt', 'Date', 'Time_Of_Day', 'DTL'], dt: 'Time', dt2types: ['Time', 'DInt', 'Int', 'UDInt', 'Date', 'Time_Of_Day', 'DTL'], dt2: 'DInt', in: [P('IN', 'dt')], out: [P('OUT', 'dt2')], desc: 'Idő- és dátumtípusok átalakítása' },
    T_ADD: { id: 158, title: 'T_ADD', en: true, tm: true, dtypes: ['Time', 'Time_Of_Day', 'DTL'], dt: 'Time', dt2types: ['Time'], dt2: 'Time', dt2sep: ' + ', in: [P('IN1', 'dt'), P('IN2', 'Time')], out: [P('OUT', 'dt')], desc: 'Időtartam hozzáadása' },
    T_SUB: { id: 159, title: 'T_SUB', en: true, tm: true, dtypes: ['Time', 'Time_Of_Day', 'DTL'], dt: 'Time', dt2types: ['Time'], dt2: 'Time', dt2sep: ' - ', in: [P('IN1', 'dt'), P('IN2', 'Time')], out: [P('OUT', 'dt')], desc: 'Időtartam kivonása' },
    T_DIFF: { id: 160, title: 'T_DIFF', en: true, tm: true, dtypes: ['DTL', 'Date', 'Time_Of_Day'], dt: 'DTL', dt2types: ['Time'], dt2: 'Time', in: [P('IN1', 'dt'), P('IN2', 'dt')], out: [P('OUT', 'Time')], desc: 'Két időpont különbsége (IN1 − IN2)' },
    T_COMBINE: { id: 161, title: 'T_COMBINE', en: true, tm: true, in: [P('IN1', 'Date'), P('IN2', 'Time_Of_Day')], out: [P('OUT', 'DTL')], desc: 'Dátum és napszak összevonása DTL-be' },
    RD_SYS_T: { id: 162, title: 'RD_SYS_T', en: true, tm: true, clock: true, in: [], out: [P('RET_VAL', 'Int', { opt: true }), P('OUT', 'DTL')], desc: 'A CPU órájának olvasása (rendszeridő, UTC)' },
    RD_LOC_T: { id: 163, title: 'RD_LOC_T', en: true, tm: true, clock: true, in: [], out: [P('RET_VAL', 'Int', { opt: true }), P('OUT', 'DTL')], desc: 'A helyi idő olvasása (időzóna és nyári idő szerint)' },
    WR_SYS_T: { id: 164, title: 'WR_SYS_T', en: true, tm: true, clock: true, in: [P('IN', 'DTL')], out: [P('RET_VAL', 'Int', { opt: true })], desc: 'A CPU órájának beállítása (rendszeridő, UTC)' },
    WR_LOC_T: { id: 165, title: 'WR_LOC_T', en: true, tm: true, clock: true, in: [P('LOCTIME', 'DTL'), P('DST', 'Bool')], out: [P('RET_VAL', 'Int', { opt: true })], desc: 'A CPU órájának beállítása helyi időben' },
    TIME_TCK: { id: 166, title: 'TIME_TCK', en: true, tm: true, in: [], out: [P('RET_VAL', 'Time')], desc: 'Rendszeridő-számláló (ms, 0..2147483647, körbefordul)' },
    // Megszakítások (Studio 0.15.0 / fw 0.13.0) – OB_NR: az OB száma (vagy a neve)
    SRT_DINT: { id: 167, title: 'SRT_DINT', en: true, irq: true, in: [P('OB_NR', 'Int'), P('DTIME', 'Time'), P('SIGN', 'Word', { opt: true })], out: [P('RET_VAL', 'Int', { opt: true })], desc: 'Késleltetett megszakítás indítása (DTIME múlva fut az OB)' },
    CAN_DINT: { id: 168, title: 'CAN_DINT', en: true, irq: true, in: [P('OB_NR', 'Int')], out: [P('RET_VAL', 'Int', { opt: true })], desc: 'Késleltetett megszakítás törlése' },
    QRY_DINT: { id: 169, title: 'QRY_DINT', en: true, irq: true, in: [P('OB_NR', 'Int')], out: [P('RET_VAL', 'Int', { opt: true }), P('STATUS', 'Word', { opt: true })], desc: 'Késleltetett megszakítás állapota' },
    SET_CINT: { id: 170, title: 'SET_CINT', en: true, irq: true, in: [P('OB_NR', 'Int'), P('CYCLE', 'UDInt'), P('PHASE', 'UDInt', { opt: true })], out: [P('RET_VAL', 'Int', { opt: true })], desc: 'Ciklikus megszakítás paraméterezése (µs; 0 = kikapcsolva)' },
    QRY_CINT: { id: 171, title: 'QRY_CINT', en: true, irq: true, in: [P('OB_NR', 'Int')], out: [P('RET_VAL', 'Int', { opt: true }), P('CYCLE', 'UDInt', { opt: true }), P('PHASE', 'UDInt', { opt: true }), P('STATUS', 'Word', { opt: true })], desc: 'Ciklikus megszakítás paramétereinek lekérdezése' },
    ATTACH: { id: 172, title: 'ATTACH', en: true, irq: true, in: [P('OB_NR', 'Int'), P('EVENT', 'DWord'), P('ADD', 'Bool', { opt: true })], out: [P('RET_VAL', 'Int', { opt: true })], desc: 'Hardveres esemény hozzárendelése egy OB-hez' },
    DETACH: { id: 173, title: 'DETACH', en: true, irq: true, in: [P('OB_NR', 'Int'), P('EVENT', 'DWord', { opt: true })], out: [P('RET_VAL', 'Int', { opt: true })], desc: 'Hardveres esemény leválasztása az OB-ről' },
    DIS_AIRT: { id: 174, title: 'DIS_AIRT', en: true, irq: true, in: [], out: [P('RET_VAL', 'Int', { opt: true })], desc: 'Megszakítások késleltetése (a végrehajtásuk az EN_AIRT-ig vár)' },
    EN_AIRT: { id: 175, title: 'EN_AIRT', en: true, irq: true, in: [], out: [P('RET_VAL', 'Int', { opt: true })], desc: 'A megszakítások késleltetésének feloldása' },
    // Elosztott I/O (Studio 0.23.0 / fw 0.15.0): egy terepi eszköz teljes be-/kimeneti adatának egyidejű (konzisztens) olvasása / írása
    // a hardverazonosítójával (rendszerállandó: "Eszköznév~IO")
    DPRD_DAT: { id: 176, title: 'DPRD_DAT', en: true, dp: true, in: [P('LADDR', 'HW_IO')], out: [P('RET_VAL', 'Int', { opt: true }), P('RECORD', 'Ptr')], desc: 'Terepi eszköz bemeneti adatainak konzisztens olvasása' },
    DPWR_DAT: { id: 177, title: 'DPWR_DAT', en: true, dp: true, in: [P('LADDR', 'HW_IO'), P('RECORD', 'Ptr')], out: [P('RET_VAL', 'Int', { opt: true })], desc: 'Terepi eszköz kimeneti adatainak konzisztens írása' },
    GET2: { id: 144, title: 'GET', internal: true, flowIn: 'REQ', flowOut: 'NDR', in: [], out: [], desc: 'GET (fw 0.9.0-s bájtkód: több terület, ipari STATUS-kódok)' },
    PUT2: { id: 145, title: 'PUT', internal: true, flowIn: 'REQ', flowOut: 'DONE', in: [], out: [], desc: 'PUT (fw 0.9.0-s bájtkód: több terület, ipari STATUS-kódok)' },
    RT: { id: 132, title: 'RT', internal: true, flowIn: 'EN', flowOut: '', in: [], out: [], desc: 'Időzítő nullázása (a -(RT)- tekercs belső doboza)' },
    JMP_LIST: { id: 140, title: 'JMP_LIST', jump: true, flowIn: 'EN', flowOut: '', varPins: { min: 2, max: 16, def: 2, what: 'Célok száma', seq: [['DEST', 0]], unit: 'cél' }, in: [P('K', 'Int')], out: [P('DEST0', 'Label', { opt: true }), P('DEST1', 'Label', { opt: true })], desc: 'Ugráslista (ugrás a K-adik címkére)' },
    SWITCH: { id: 141, title: 'SWITCH', jump: true, flowIn: 'EN', flowOut: '', dtypes: ['Int', 'DInt', 'Real', 'Time', 'Byte', 'Word', 'DWord'], dt: 'Int', varPins: { min: 1, max: 16, def: 2, what: 'Összehasonlítások száma', seq: [['IN', 0], ['DEST', 0]], unit: 'összehasonlítás' }, in: [P('K', 'dt'), P('IN0', 'dt', { label: '==' }), P('IN1', 'dt', { label: '==' })], out: [P('DEST0', 'Label', { opt: true }), P('DEST1', 'Label', { opt: true }), P('ELSE', 'Label', { opt: true })], desc: 'Ugráselosztó (K összehasonlítása, ugrás az első teljesülőhöz)' },
  };
  // Doboz alapértelmezések
  for (const [k, b] of Object.entries(BOX)) {
    b.key = k;
    if (b.en) { b.flowIn = 'EN'; b.flowOut = 'ENO'; }
    if (b.cmp) { b.flowIn = ''; b.flowOut = ''; }
    if (b.flowIn === undefined) b.flowIn = '';
    if (b.flowOut === undefined) b.flowOut = '';
  }
  // A régebbi firmware ezeknél csak az első két bemenetet / az első kimenetet kezelné
  const FW051_EXPAND = new Set(['ADD', 'MUL', 'MIN', 'MAX', 'AND_W', 'OR_W', 'XOR_W', 'MOVE']);
  const BOX_BY_ID = {};
  for (const b of Object.values(BOX)) BOX_BY_ID[b.id] = b;

  // Változó lábszámú dobozok (CALCULATE, MUX, DEMUX, JMP_LIST, SWITCH): a lábak száma az elem `n` mezőjéből,
  // a SWITCH összehasonlításai az elem `cmps` tömbjéből jönnek. A kibontott definíció gyorsítótárban van,
  // így ugyanarra az elemre mindig ugyanazok a láb-objektumok jönnek vissza.
  const SWITCH_CMPS = ['==', '<>', '<', '<=', '>', '>='];
  const SWITCH_CMP_BOX = { '==': 'CMP_EQ', '<>': 'CMP_NE', '<': 'CMP_LT', '<=': 'CMP_LE', '>': 'CMP_GT', '>=': 'CMP_GE' };
  function varPinCount(el, b) {
    b = b || BOX[el && el.k];
    if (!b || !b.varPins) return 0;
    const n = parseInt(el && el.n, 10);
    return Math.max(b.varPins.min, Math.min(b.varPins.max, n >= 1 ? n : b.varPins.def));
  }
  const switchCmpOf = (el, i) => { const c = el && Array.isArray(el.cmps) ? el.cmps[i] : null; return SWITCH_CMPS.indexOf(c) >= 0 ? c : '=='; };
  const boxDefCache = new Map();
  function boxDefOf(el) {
    const b = BOX[el && el.k];
    if (!b || !b.varPins) return b;
    const n = varPinCount(el, b);
    const rng = Array.from({ length: n }, (_, i) => i);
    const cmps = b.key === 'SWITCH' ? rng.map((i) => switchCmpOf(el, i)).join(',') : '';
    const ck = b.key + '|' + n + '|' + cmps;
    if (boxDefCache.has(ck)) return boxDefCache.get(ck);
    let pins;
    switch (b.key) {
      case 'CALCULATE': case 'ADD': case 'MUL': case 'MIN': case 'MAX': case 'AND_W': case 'OR_W': case 'XOR_W':
        pins = { in: rng.map((i) => P('IN' + (i + 1), 'dt')), out: [P('OUT', 'dt')] }; break;
      // MOVE: OUT1 kötelező, a beszúrt további kimenetek (OUT2…) üresen is maradhatnak
      case 'MOVE': pins = { in: [P('IN', 'dt')], out: rng.map((i) => P('OUT' + (i + 1), 'dt', i ? { opt: true } : undefined)) }; break;
      case 'MUX': pins = { in: [P('K', 'Int')].concat(rng.map((i) => P('IN' + i, 'dt')), [P('ELSE', 'dt', { opt: true })]), out: [P('OUT', 'dt')] }; break;
      case 'DEMUX': pins = { in: [P('K', 'Int'), P('IN', 'dt')], out: rng.map((i) => P('OUT' + i, 'dt', { opt: true })).concat([P('ELSE', 'dt', { opt: true })]) }; break;
      case 'JMP_LIST': pins = { in: [P('K', 'Int')], out: rng.map((i) => P('DEST' + i, 'Label', { opt: true })) }; break;
      case 'GET': case 'PUT': { const ln = b.key === 'GET' ? 'RD_' : 'SD_'; pins = { in: [P('ID', 'Word')].concat(rng.map((i) => P('ADDR_' + (i + 1), 'Ptr')), rng.map((i) => P(ln + (i + 1), 'Ptr'))), out: [P('ERROR', 'Bool', { opt: true }), P('STATUS', 'Word', { opt: true })] }; break; }
      case 'SWITCH': pins = { in: [P('K', 'dt')].concat(rng.map((i) => P('IN' + i, 'dt', { label: switchCmpOf(el, i) }))), out: rng.map((i) => P('DEST' + i, 'Label', { opt: true })).concat([P('ELSE', 'Label', { opt: true })]) }; break;
    }
    const d = Object.assign({}, b, pins, { n });
    boxDefCache.set(ck, d);
    return d;
  }

  // TIA „Bemenet beszúrása / Kimenet beszúrása” (Insert input / output): a bővíthető dobozok (varPins.seq) lábai
  // névsorozatok (IN1, IN2… / IN0, IN1… / OUT1… / DEST0…). varPinIndex: a láb hányadik a sorozatban (-1 = nem bővíthető láb).
  function varPinIndex(el, pinName) {
    const b = BOX[el && el.k];
    if (!b || !b.varPins || !b.varPins.seq) return -1;
    const n = varPinCount(el, b);
    for (const [pre, base] of b.varPins.seq) {
      const m = new RegExp('^' + pre + '(\\d+)$').exec(String(pinName || ''));
      if (m) { const i = +m[1] - base; if (i >= 0 && i < n) return i; }
    }
    return -1;
  }
  // A sorozatok i. és j. lába közti átrendezéshez: a régi index → új index leképezés alapján átírja a lábak
  // operandusait, az elé kötött logikát (pinNets), a SWITCH összehasonlításait és a CALCULATE képletét.
  function remapVarPins(el, b, oldN, newN, map) {
    const pins = el.pins || (el.pins = {});
    for (const [pre, base] of b.varPins.seq) {
      for (const store of [pins, el.pinNets]) {
        if (!store) continue;
        const old = {};
        for (let i = 0; i < oldN; i++) { const k = pre + (base + i); if (store[k] !== undefined) old[i] = store[k]; delete store[k]; }
        for (let i = 0; i < oldN; i++) { const j = map(i); if (j >= 0 && j < newN && old[i] !== undefined) store[pre + (base + j)] = old[i]; }
      }
    }
    if (el.pinNets && !Object.keys(el.pinNets).length) delete el.pinNets;
    if (b.key === 'SWITCH') {
      const cmps = Array.from({ length: oldN }, (_, i) => switchCmpOf(el, i));
      const nc = Array.from({ length: newN }, () => '==');
      cmps.forEach((c, i) => { const j = map(i); if (j >= 0 && j < newN) nc[j] = c; });
      el.cmps = nc;
    }
    if (b.key === 'CALCULATE' && typeof el.expr === 'string')
      el.expr = el.expr.replace(/\bIN(\d+)\b/gi, (w, d) => { const j = map(+d - 1); return j >= 0 ? 'IN' + (j + 1) : w; });
    el.n = newN;
  }
  // Új láb a sorozat `at`. helyére (0-tól; a régi `at`. és a többi eggyel lejjebb kerül). Visszaad: sikerült-e.
  function insertVarPin(el, at) {
    const b = BOX[el && el.k];
    if (!b || !b.varPins || !b.varPins.seq) return false;
    const n = varPinCount(el, b);
    if (n >= b.varPins.max) return false;
    at = Math.max(0, Math.min(n, at === undefined || at === null ? n : at));
    remapVarPins(el, b, n, n + 1, (i) => (i < at ? i : i + 1));
    return true;
  }
  // A sorozat `at`. lábának törlése (a többi feljebb csúszik)
  function removeVarPin(el, at) {
    const b = BOX[el && el.k];
    if (!b || !b.varPins || !b.varPins.seq) return false;
    const n = varPinCount(el, b);
    if (n <= b.varPins.min || at < 0 || at >= n) return false;
    remapVarPins(el, b, n, n - 1, (i) => (i < at ? i : i === at ? -1 : i - 1));
    return true;
  }

  // A doboz operandus-lábai a bájtkódban ebben a sorrendben szerepelnek
  function boxOperandPins(b) {
    const pins = [];
    if (b.top) pins.push(b.top);
    if (b.bottom) pins.push(b.bottom);
    for (const p of b.in) pins.push(p);
    for (const p of b.out) pins.push(p);
    return pins;
  }

  // Érintkezők és tekercsek
  const CONTACTS = {
    NO: { sym: '| |', desc: 'Záróérintkező (NO)' },
    NC: { sym: '|/|', desc: 'Nyitóérintkező (NC)' },
    NOT: { sym: 'NOT', desc: 'Eredmény (RLO) negálása', noOp: true },
    P: { sym: '|P|', desc: 'Operandus felfutó éle', mem: true },
    N: { sym: '|N|', desc: 'Operandus lefutó éle', mem: true },
  };
  const COILS = {
    '=': { sym: '( )', desc: 'Kimeneti tekercs' },
    '/': { sym: '(/)', desc: 'Negált tekercs' },
    S: { sym: '(S)', desc: 'Beállítás (set)' },
    R: { sym: '(R)', desc: 'Törlés (reset)' },
    P: { sym: '(P)', desc: 'Felfutó élre impulzus', mem: true },
    N: { sym: '(N)', desc: 'Lefutó élre impulzus', mem: true },
    SET_BF: { sym: 'SET_BF', desc: 'Bitmező beállítása', count: true },
    RESET_BF: { sym: 'RESET_BF', desc: 'Bitmező törlése', count: true },
    JMP: { sym: 'JMP', desc: 'Ugrás, ha RLO = 1', label: true },
    JMPN: { sym: 'JMPN', desc: 'Ugrás, ha RLO = 0', label: true },
    RET: { sym: 'RET', desc: 'Visszatérés', noOp: true },
    // Időzítő-tekercsek (0.5.8): az operandus az időzítő példánya (el.inst), az idő el.pt; az RLO továbbmegy
    TP: { sym: 'TP', desc: 'Impulzus indítása (időzítő-tekercs)', timer: true },
    TON: { sym: 'TON', desc: 'Bekapcsolás-késleltetés (időzítő-tekercs)', timer: true },
    TOF: { sym: 'TOF', desc: 'Kikapcsolás-késleltetés (időzítő-tekercs)', timer: true },
    TONR: { sym: 'TONR', desc: 'Tároló bekapcsolás-késleltetés (időzítő-tekercs)', timer: true },
    RT: { sym: 'RT', desc: 'Időzítő nullázása', timerRef: true },
    PT: { sym: 'PT', desc: 'Időtartam betöltése az időzítő példányába', timerRef: true, pt: true },
  };
  const TIMER_KINDS = ['TP', 'TON', 'TOF', 'TONR'];

  // ------------------------------------------------------------------
  // Utasításlista a felülethez (TIA Portal V20 - Alapvető utasítások)
  //  mk(): létrehozza az új elemet. ready:false -> később érkezik
  // ------------------------------------------------------------------
  const C = (k) => ({ mk: () => ({ t: 'C', k, op: '' }) });
  const O = (k) => ({ mk: () => ({ t: 'O', k, op: '' }) });
  const B = (k) => ({ mk: () => Object.assign({ t: 'B', k, dt: BOX[k].dt || '', dt2: BOX[k].dt2 || '', inst: '', pins: {} }, BOX[k].varPins ? { n: BOX[k].varPins.def } : {}, k === 'CALCULATE' ? { expr: 'IN1 + IN2' } : {}) });
  const OT = (k) => ({ mk: () => (COILS[k].timer || COILS[k].pt ? { t: 'O', k, op: '', inst: '', pt: 'T#1s' } : { t: 'O', k, op: '', inst: '' }) });
  const BI = (k, name) => Object.assign({ name: name || k, desc: BOX[k].desc }, B(k));
  const CATALOG = [
    { cat: 'Bitlogikai műveletek', items: [
      Object.assign({ name: '-| |-', fbd: 'Bemenet (&)', desc: CONTACTS.NO.desc, key: 'F9' }, C('NO')),
      Object.assign({ name: '-|/|-', fbd: 'Negált bemenet', desc: CONTACTS.NC.desc, key: 'F10' }, C('NC')),
      Object.assign({ name: '-|NOT|-', fbd: 'NOT', desc: CONTACTS.NOT.desc }, C('NOT')),
      Object.assign({ name: '-( )-', fbd: '=', desc: COILS['='].desc, key: 'Shift+F7' }, O('=')),
      Object.assign({ name: '-(/)-', fbd: '/=', desc: COILS['/'].desc }, O('/')),
      Object.assign({ name: '-(R)-', fbd: 'R', desc: COILS.R.desc }, O('R')),
      Object.assign({ name: '-(S)-', fbd: 'S', desc: COILS.S.desc }, O('S')),
      Object.assign({ name: 'SET_BF', desc: COILS.SET_BF.desc }, O('SET_BF')),
      Object.assign({ name: 'RESET_BF', desc: COILS.RESET_BF.desc }, O('RESET_BF')),
      Object.assign({ name: 'SR', desc: BOX.SR.desc }, B('SR')),
      Object.assign({ name: 'RS', desc: BOX.RS.desc }, B('RS')),
      Object.assign({ name: '-|P|-', fbd: 'P', desc: CONTACTS.P.desc }, C('P')),
      Object.assign({ name: '-|N|-', fbd: 'N', desc: CONTACTS.N.desc }, C('N')),
      Object.assign({ name: '-(P)-', fbd: 'P=', desc: COILS.P.desc }, O('P')),
      Object.assign({ name: '-(N)-', fbd: 'N=', desc: COILS.N.desc }, O('N')),
      Object.assign({ name: 'P_TRIG', desc: BOX.P_TRIG.desc }, B('P_TRIG')),
      Object.assign({ name: 'N_TRIG', desc: BOX.N_TRIG.desc }, B('N_TRIG')),
      Object.assign({ name: 'R_TRIG', desc: BOX.R_TRIG.desc }, B('R_TRIG')),
      Object.assign({ name: 'F_TRIG', desc: BOX.F_TRIG.desc }, B('F_TRIG')),
    ] },
    { cat: 'Időzítők', items: ['TP', 'TON', 'TOF', 'TONR'].map((k) => BI(k))
      .concat(['TP', 'TON', 'TOF', 'TONR', 'RT', 'PT'].map((k) => Object.assign({ name: '-(' + k + ')-', desc: COILS[k].desc }, OT(k)))) },
    { cat: 'Számlálók', items: ['CTU', 'CTD', 'CTUD'].map((k) => BI(k)) },
    { cat: 'Összehasonlítók', items: ['CMP_EQ', 'CMP_NE', 'CMP_GE', 'CMP_LE', 'CMP_GT', 'CMP_LT', 'IN_RANGE', 'OUT_RANGE', 'OK', 'NOT_OK'].map((k) => BI(k, k.startsWith('CMP') ? 'CMP ' + BOX[k].title : k)) },
    { cat: 'Matematikai függvények', items: ['CALCULATE', 'ADD', 'SUB', 'MUL', 'DIV', 'MOD', 'NEG', 'INC', 'DEC', 'ABS', 'MIN', 'MAX', 'LIMIT', 'SQR', 'SQRT', 'LN', 'EXP', 'SIN', 'COS', 'TAN', 'ASIN', 'ACOS', 'ATAN', 'FRAC', 'EXPT'].map((k) => BI(k)) },
    { cat: 'Mozgatás', items: ['MOVE', 'MOVE_BLK', 'UMOVE_BLK', 'FILL_BLK', 'UFILL_BLK', 'SWAP'].map((k) => BI(k)) },
    { cat: 'Szöveg (String)', items: ['S_MOVE', 'S_CONV', 'LEN', 'CONCAT', 'LEFT', 'RIGHT', 'MID', 'FIND', 'DELETE', 'INSERT', 'REPLACE'].map((k) => BI(k)) },
    { cat: 'Dátum és idő', items: ['T_CONV', 'T_ADD', 'T_SUB', 'T_DIFF', 'T_COMBINE', 'RD_SYS_T', 'RD_LOC_T', 'WR_SYS_T', 'WR_LOC_T', 'TIME_TCK'].map((k) => BI(k)) },
    { cat: 'Konvertálás', items: ['CONV', 'ROUND', 'TRUNC', 'CEIL', 'FLOOR', 'NORM_X', 'SCALE_X'].map((k) => BI(k)) },
    { cat: 'Programvezérlés', items: [
      Object.assign({ name: '-(JMP)', desc: COILS.JMP.desc }, O('JMP')),
      Object.assign({ name: '-(JMPN)', desc: COILS.JMPN.desc }, O('JMPN')),
      { name: 'LABEL', desc: 'Ugrási címke (a hálózat tulajdonságainál adható meg)', ready: false, info: true },
      BI('JMP_LIST'), BI('SWITCH'),
      Object.assign({ name: '-(RET)', desc: COILS.RET.desc }, O('RET')),
      BI('RE_TRIGR'), BI('STP'),
    ] },
    { cat: 'Szó-logikai műveletek', items: [['AND_W', 'AND'], ['OR_W', 'OR'], ['XOR_W', 'XOR'], ['INV', 'INV'], ['DECO'], ['ENCO'], ['SEL'], ['MUX'], ['DEMUX']].map(([k, n]) => BI(k, n)) },
    { cat: 'Megszakítások', items: ['SRT_DINT', 'CAN_DINT', 'QRY_DINT', 'SET_CINT', 'QRY_CINT', 'ATTACH', 'DETACH', 'DIS_AIRT', 'EN_AIRT'].map((k) => BI(k)) },
    { cat: 'Elosztott I/O', items: ['DPRD_DAT', 'DPWR_DAT'].map((k) => BI(k)) },
    { cat: 'Kommunikáció', items: ['GET', 'PUT'].map((k) => BI(k)) },
    { cat: 'Léptetés és forgatás', items: ['SHR', 'SHL', 'ROR', 'ROL'].map((k) => Object.assign({ name: k, desc: BOX[k].desc }, B(k))) },
  ];
  for (const c of CATALOG) for (const it of c.items) if (it.ready === undefined) it.ready = true;

  // ------------------------------------------------------------------
  // Eszközprofilok (alapértelmezett lábkiosztás)
  // ------------------------------------------------------------------
  const PIN_KIND = { DI: 1, DO: 2, AI: 3, STATUS: 4, PFAIL: 5, AIX: 6 };
  // Külső analóg bemenet: ADS1115 (I2C) – csatorna 0..3, cím 0x48..0x4B; mód 1 = 0–10 V (47k/10k osztó, PGA ±2,048 V)
  const AIX_MODES = { 1: '0–10 V' };
  const AIX_DEFAULT_I2C = { 'esp32c6-supermini': { sda: 22, scl: 23 }, 'esp32-devkit': { sda: 21, scl: 22 }, 'esp32s3-devkit': { sda: 8, scl: 9 }, 'esp32c3-supermini': { sda: 8, scl: 9 }, 'taltos-s3': { sda: 21, scl: 47 } };
  function i2cPinsOf(dev) { return dev.i2c && dev.i2c.sda !== undefined ? dev.i2c : AIX_DEFAULT_I2C[dev.profile] || { sda: 22, scl: 23 }; }
  // Modbus RTU állapotbájt (fw 0.3.9): 0 = rendben, 1 = időtúllépés, 2 = hibás keret, 0x80|kód = kivétel, 0xFF = még nincs adat
  const MB_STATUS = { 0: 'rendben', 1: 'nem válaszol (időtúllépés)', 2: 'hibás keret (CRC/hossz)', 3: 'eltérő konfiguráció (a HMI-panelen más HMI-terv van)', 4: 'azonosság-hiba (nem HMI-panel válaszol)', 255: 'még nincs adat' };
  const MB_EXC = { 1: 'érvénytelen funkció', 2: 'érvénytelen regisztercím', 3: 'érvénytelen adat', 4: 'eszközhiba', 6: 'az eszköz foglalt' };
  function mbStatusText(v) { v &= 0xFF; if (MB_STATUS[v]) return MB_STATUS[v]; if (v & 0x80) return 'Modbus-kivétel ' + (v & 0x7F) + (MB_EXC[v & 0x7F] ? ' (' + MB_EXC[v & 0x7F] + ')' : ''); return 'ismeretlen (' + v + ')'; }
  // Modbus RTU master (RS485, fw 0.3.9): a soros port lábai, sebesség, keretformátum, tételek (olvasás → %IW, írás ← %QW)
  const MB_BAUDS = [1200, 2400, 4800, 9600, 19200, 38400, 57600, 115200];
  const MB_FORMATS = ['8N1', '8E1', '8O1', '8N2'];
  const MB_FUNCS = { 3: '03 – tartóreg. olvasása', 4: '04 – bemeneti reg. olvasása', 6: '06 – egy reg. írása', 16: '16 – több reg. írása' };
  // DE = null: automatikus irányváltású átalakító (pl. „SCM” TTL-RS485, nincs DE láb) – ez az alap
  const MB_DEFAULT_PINS = { 'esp32c6-supermini': { tx: 6, rx: 7, de: null }, 'esp32-devkit': { tx: 17, rx: 16, de: null }, 'esp32s3-devkit': { tx: 17, rx: 18, de: null }, 'esp32c3-supermini': { tx: 6, rx: 7, de: null }, 'taltos-s3': { tx: 8, rx: 3, de: null } };
  function modbusDefaults(profile) {
    const p = MB_DEFAULT_PINS[profile] || { tx: 6, rx: 7, de: null };
    return { enabled: false, tx: p.tx, rx: p.rx, de: p.de, baud: 9600, format: '8N1', timeoutMs: 300, items: [] };
  }
  function mbIsWrite(fc) { return +fc === 6 || +fc === 16; }
  // DI bemeneti szűrés (ms), mint az S7-1200 – index a láb flags 2..5. bitjébe; alapérték 6,4 ms
  const INPUT_FILTERS = [0, 0.1, 0.2, 0.4, 0.8, 1.6, 3.2, 6.4, 10, 12.8, 20];
  const DEFAULT_FILTER = 6.4;
  function filterIndex(ms) {
    const v = parseFloat(String(ms === undefined || ms === null || ms === '' ? DEFAULT_FILTER : ms).replace(',', '.'));
    if (!(v > 0)) return 0;
    let best = 1;
    for (let i = 1; i < INPUT_FILTERS.length; i++) if (Math.abs(INPUT_FILTERS[i] - v) < Math.abs(INPUT_FILTERS[best] - v)) best = i;
    return best;
  }
  // Bővítőmodulok a nyers lapokhoz (0.26.0): ugyanazok a kis áramkörök, amelyek a Táltos PLC-kben is vannak (vagy a tervükben szerepelnek).
  // `fw: false`: beállítható, a fordító ellenőrzi és a szimulátorban él, de a firmware még nem kezeli – valódi lapon nem működik.
  const EXT_MODULES = {
    rs485: { name: 'RS485 (Modbus RTU)', part: 'TTL–RS485 átalakító', fw: true, desc: 'Soros busz terepi eszközökhöz és más PLC-khez. Automatikus irányváltású modulhoz irányvezérlő láb nem kell.' },
    eth: { name: 'Ethernet', part: 'W5500 (SPI)', fw: true, noFw: ['esp32c3-supermini', 'esp32c6-supermini'], desc: 'Vezetékes hálózati csatlakozó. Az RST a lap EN lábára megy, az INT szabadon marad.' },
    ai: { name: '4 analóg bemenet', part: 'ADS1115 (I2C)', fw: true, max: 4, desc: 'Négy 0–10 V-os bemenet, csatornánként 47k/10k osztóval.' },
    io: { name: '16 be-/kimenet', part: 'MCP23017 (I2C)', fw: false, max: 8, desc: 'Digitális I/O-bővítő az analóg modullal közös I2C-buszon.' },
    pfail: { name: 'Tápkimaradás-érzékelő', part: 'optocsatoló a 24 V-on', fw: true, desc: 'A 24 V eltűnésekor a PLC azonnal ment, és kikapcsolja a kimeneteket. A láb tápkimaradáskor magas; bekötetlenül a felhúzó miatt folyamatos tápkimaradást jelez.' },
  };
  // Kezeli-e a firmware a bővítőt ezen a lapon. Ethernet: fw 0.16.0-tól az S3-on és a WROOM-on; a C6 / C3 alkalmazás-partíciójába nem fér be.
  // A felhasználó döntése (2026-12-25): a C6 / C3 lapon az Ethernet nem is vehető fel (kevés a láb); a régi projektben felvett megmarad és eltávolítható.
  const extFw = (t, dev) => { const m = EXT_MODULES[t]; return !!m && m.fw && !(m.noFw || []).includes(dev && dev.profile); };
  const extOffered = (t, dev) => !((EXT_MODULES[t] || {}).noFw || []).includes(dev && dev.profile);
  // Ajánlott lábak laponként (az RS485-é: MB_DEFAULT_PINS). A csoportok nem ütköznek egymással, így egy lapon mind együtt is felfér.
  const EXT_PINS = {
    'esp32c3-supermini': { i2c: { sda: 0, scl: 1 }, pfail: 20 },
    'esp32c6-supermini': { i2c: { sda: 22, scl: 23 }, pfail: 16 },
    'esp32s3-devkit': { eth: { sclk: 12, miso: 13, mosi: 14, cs: 21 }, i2c: { sda: 8, scl: 9 }, pfail: 16 },
    'esp32-devkit': { eth: { sclk: 18, miso: 19, mosi: 23, cs: 5 }, i2c: { sda: 21, scl: 22 }, pfail: 4 },
  };
  const ETH_LINES = [['sclk', 'SCLK'], ['miso', 'MISO'], ['mosi', 'MOSI'], ['cs', 'CS']];
  // MCP23017: a 7-es és a 15-ös csatorna (GPA7, GPB7) az újabb adatlap szerint csak kimenet lehet
  const MCP_OUT_ONLY = [7, 15];
  const MCP_LAYOUTS = { mix: '7 bemenet + 9 kimenet', di: '14 bemenet + 2 kimenet', dq: '16 kimenet' };
  const isMcp = (p) => !!p && p.mcp !== undefined && p.mcp !== null;
  const mcpChName = (ch) => 'GP' + (ch < 8 ? 'A' : 'B') + (ch & 7);
  const PROFILES = {
    // szimulált CPU: nincs lapka, nincsenek lábak (lásd SIM_MODULES)
    'taltos-sim': { name: 'Táltos SIM (szimulált)', chip: '', virtual: true, gpios: [], reserved: {}, adc: [], strapping: [], pins: [] },
    'esp32c6-supermini': {
      name: 'ESP32-C6 SuperMini', chip: 'ESP32-C6',
      gpios: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23],
      reserved: { 12: 'USB D-', 13: 'USB D+', 24: 'Flash', 25: 'Flash', 26: 'Flash', 27: 'Flash', 28: 'Flash', 29: 'Flash', 30: 'Flash' },
      adc: [0, 1, 2, 3, 4, 5, 6],
      // Csak a 8 és a 9 számít: GPIO9 alacsonyan = letöltési mód, GPIO8 a letöltési módhoz kell.
      // A 4/5 (JTAG-forrás) és a 15 (ROM-napló) csak eFuse-zal beállítva hatásos – a gyári lapon szabadon használható.
      strapping: [8, 9],
      safeOut: [15],
      bootNoise: { 16: 'UART0 TX – indításkor rendszerüzeneteket küld, a kimenet ilyenkor rövid impulzusokat ad' },
      notes: { 16: 'UART TX – tartalék', 17: 'UART RX', 21: 'középső pont', 22: 'középső pont – I2C SDA', 23: 'középső pont – I2C SCL' },
      pins: [
        // 0.2.8-tól 9 DI: a BOOT gomb (GPIO9, indító láb) nincs kivezetve a hordozólapra, ezért nincs a kiosztásban
        { addr: '%I0.0', kind: 'DI', gpio: 18, invert: true, pullup: true, comment: 'GND-re kötve = 1' },
        { addr: '%I0.1', kind: 'DI', gpio: 19, invert: true, pullup: true, comment: 'GND-re kötve = 1' },
        { addr: '%I0.2', kind: 'DI', gpio: 20, invert: true, pullup: true, comment: 'GND-re kötve = 1' },
        { addr: '%I0.3', kind: 'DI', gpio: 14, invert: true, pullup: true, comment: 'GND-re kötve = 1' },
        { addr: '%I0.4', kind: 'DI', gpio: 17, invert: true, pullup: true, comment: 'GND-re kötve = 1' },
        { addr: '%I0.5', kind: 'DI', gpio: 0, invert: true, pullup: true, comment: 'GND-re kötve = 1' },
        { addr: '%I0.6', kind: 'DI', gpio: 6, invert: true, pullup: true, comment: 'GND-re kötve = 1' },
        { addr: '%I0.7', kind: 'DI', gpio: 7, invert: true, pullup: true, comment: 'GND-re kötve = 1' },
        { addr: '%I1.0', kind: 'DI', gpio: 21, invert: true, pullup: true, comment: 'GND-re kötve = 1 (forrasztópont a lap közepén)' },
        { addr: '%Q0.0', kind: 'DO', gpio: 15, invert: false, pullup: false, comment: 'Kék LED a lapon' },
        { addr: '%Q0.1', kind: 'DO', gpio: 1, invert: false, pullup: false, comment: '' },
        { addr: '%Q0.2', kind: 'DO', gpio: 2, invert: false, pullup: false, comment: '' },
        { addr: '%Q0.3', kind: 'DO', gpio: 3, invert: false, pullup: false, comment: '' },
        { addr: '%Q0.4', kind: 'DO', gpio: 4, invert: false, pullup: false, comment: '' },
        { addr: '%Q0.5', kind: 'DO', gpio: 5, invert: false, pullup: false, comment: '' },
        { addr: '', kind: 'STATUS', gpio: 8, invert: false, pullup: false, comment: 'RGB LED: RUN zöld, STOP sárga, hiba piros' },
      ],
      // A 0.2.1-ig érvényes alapkiosztás (GPIO21-23 a lap hátoldalán) – ha egy projekt még ezt használja
      // változtatás nélkül, betöltéskor a `legacyTarget` kiosztásra cseréljük. A cél a 0.2.7-es (10 DI) kiosztás,
      // mert abban a régi címek ugyanazt a lábat jelentik (%I0.0 = GPIO9, %I0.1 = GPIO18 …); a 0.2.8-as újraszámozott
      // kiosztásra átállítani a régi programok jelentését csendben megváltoztatná. A 0.2.7-es projekteket nem bántjuk.
      legacyTarget: [
        { addr: '%I0.0', kind: 'DI', gpio: 9, invert: true, pullup: true, comment: 'BOOT gomb a lapon' },
        { addr: '%I0.1', kind: 'DI', gpio: 18, invert: true, pullup: true, comment: 'GND-re kötve = 1' },
        { addr: '%I0.2', kind: 'DI', gpio: 19, invert: true, pullup: true, comment: 'GND-re kötve = 1' },
        { addr: '%I0.3', kind: 'DI', gpio: 20, invert: true, pullup: true, comment: 'GND-re kötve = 1' },
        { addr: '%I0.4', kind: 'DI', gpio: 14, invert: true, pullup: true, comment: 'GND-re kötve = 1' },
        { addr: '%I0.5', kind: 'DI', gpio: 17, invert: true, pullup: true, comment: 'GND-re kötve = 1' },
        { addr: '%I0.6', kind: 'DI', gpio: 0, invert: true, pullup: true, comment: 'GND-re kötve = 1' },
        { addr: '%I0.7', kind: 'DI', gpio: 6, invert: true, pullup: true, comment: 'GND-re kötve = 1' },
        { addr: '%I1.0', kind: 'DI', gpio: 7, invert: true, pullup: true, comment: 'GND-re kötve = 1' },
        { addr: '%I1.1', kind: 'DI', gpio: 21, invert: true, pullup: true, comment: 'GND-re kötve = 1 (forrasztópont a lap közepén)' },
        { addr: '%Q0.0', kind: 'DO', gpio: 15, invert: false, pullup: false, comment: 'Kék LED a lapon' },
        { addr: '%Q0.1', kind: 'DO', gpio: 1, invert: false, pullup: false, comment: '' },
        { addr: '%Q0.2', kind: 'DO', gpio: 2, invert: false, pullup: false, comment: '' },
        { addr: '%Q0.3', kind: 'DO', gpio: 3, invert: false, pullup: false, comment: '' },
        { addr: '%Q0.4', kind: 'DO', gpio: 4, invert: false, pullup: false, comment: '' },
        { addr: '%Q0.5', kind: 'DO', gpio: 5, invert: false, pullup: false, comment: '' },
        { addr: '', kind: 'STATUS', gpio: 8, invert: false, pullup: false, comment: 'RGB LED: RUN zöld, STOP sárga, hiba piros' },
      ],
      legacyPins: [
        ['DI9', 'DI18', 'DI19', 'DI20', 'DI21', 'DO15', 'DO22', 'DO23', 'DO14', 'AI1', 'STATUS8'], // 0.2.1-ig
        ['DI9', 'DI18', 'DI19', 'DI20', 'DI14', 'DI17', 'DO15', 'DO1', 'DO2', 'DO3', 'DO4', 'DO5', 'DO6', 'DO7', 'STATUS8'], // 0.2.2 első változat (GPIO0 nélkül)
        ['DI9', 'DI18', 'DI19', 'DI20', 'DI14', 'DI17', 'DI0', 'DO15', 'DO1', 'DO2', 'DO3', 'DO4', 'DO5', 'DO6', 'DO7', 'STATUS8'], // 0.2.2–0.2.6: 7 DI + 8 DO
      ],
      // I2C (külső analóg modul, ADS1115): a lap közepén lévő forrasztópontokon
      i2cNote: 'I2C: SDA = GPIO22, SCL = GPIO23 (forrasztópontok a lap közepén)',
    },
    'esp32-devkit': {
      name: 'ESP32 DevKit (WROOM)', chip: 'ESP32',
      gpios: [0, 2, 4, 5, 12, 13, 14, 15, 16, 17, 18, 19, 21, 22, 23, 25, 26, 27, 32, 33, 34, 35, 36, 39],
      reserved: { 1: 'UART TX', 3: 'UART RX', 6: 'Flash', 7: 'Flash', 8: 'Flash', 9: 'Flash', 10: 'Flash', 11: 'Flash' },
      adc: [32, 33, 34, 35, 36, 39],
      inputOnly: [34, 35, 36, 39],
      strapping: [0, 2, 5, 12, 15],
      safeOut: [2],
      pins: [
        { addr: '%I0.0', kind: 'DI', gpio: 0, invert: true, pullup: true, comment: 'BOOT gomb a lapon' },
        { addr: '%I0.1', kind: 'DI', gpio: 16, invert: true, pullup: true, comment: 'GND-re kötve = 1' },
        { addr: '%I0.2', kind: 'DI', gpio: 17, invert: true, pullup: true, comment: 'GND-re kötve = 1' },
        { addr: '%I0.3', kind: 'DI', gpio: 18, invert: true, pullup: true, comment: 'GND-re kötve = 1' },
        { addr: '%Q0.0', kind: 'DO', gpio: 2, invert: false, pullup: false, comment: 'Kék LED a lapon' },
        { addr: '%Q0.1', kind: 'DO', gpio: 25, invert: false, pullup: false, comment: '' },
        { addr: '%Q0.2', kind: 'DO', gpio: 26, invert: false, pullup: false, comment: '' },
        { addr: '%Q0.3', kind: 'DO', gpio: 27, invert: false, pullup: false, comment: '' },
        { addr: '%IW2', kind: 'AI', gpio: 34, invert: false, pullup: false, comment: 'Analóg 0..3,3 V -> 0..27648' },
      ],
    },
    'esp32s3-devkit': {
      name: 'ESP32-S3 DevKitC', chip: 'ESP32-S3',
      gpios: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 21, 38, 39, 40, 41, 42, 47, 48],
      reserved: { 19: 'USB D-', 20: 'USB D+', 26: 'Flash/PSRAM', 27: 'Flash/PSRAM', 28: 'Flash/PSRAM', 29: 'Flash/PSRAM', 30: 'Flash/PSRAM', 31: 'Flash/PSRAM', 32: 'Flash/PSRAM' },
      adc: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
      strapping: [0, 3, 45, 46],
      pins: [
        { addr: '%I0.0', kind: 'DI', gpio: 0, invert: true, pullup: true, comment: 'BOOT gomb a lapon' },
        { addr: '%I0.1', kind: 'DI', gpio: 4, invert: true, pullup: true, comment: 'GND-re kötve = 1' },
        { addr: '%I0.2', kind: 'DI', gpio: 5, invert: true, pullup: true, comment: 'GND-re kötve = 1' },
        { addr: '%Q0.0', kind: 'DO', gpio: 10, invert: false, pullup: false, comment: '' },
        { addr: '%Q0.1', kind: 'DO', gpio: 11, invert: false, pullup: false, comment: '' },
        { addr: '%IW2', kind: 'AI', gpio: 1, invert: false, pullup: false, comment: 'Analóg 0..3,3 V -> 0..27648' },
        { addr: '', kind: 'STATUS', gpio: 48, invert: false, pullup: false, comment: 'RGB LED (lapfüggő: 38 vagy 48)' },
      ],
    },
    // Táltos S3 / S3C hordozólap (tervezett, 2026-12): YD-ESP32-S3 N16R8 (WROOM-1), optocsatolós 24 V-os bemenetek,
    // high-side kimenetek, ADS1115 (4 AI), tápkimaradás-érzékelő. Natív USB (GPIO19/20) a Studióé; a UART0 (43/44) a CH343-é.
    'taltos-s3': {
      name: 'Táltos S3 hordozólap (ESP32-S3)', chip: 'ESP32-S3',
      gpios: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 21, 38, 39, 40, 41, 42, 45, 46, 47, 48],
      reserved: { 19: 'USB D-', 20: 'USB D+', 26: 'Flash/PSRAM', 27: 'Flash/PSRAM', 28: 'Flash/PSRAM', 29: 'Flash/PSRAM', 30: 'Flash/PSRAM', 31: 'Flash/PSRAM', 32: 'Flash/PSRAM', 35: 'PSRAM (N16R8)', 36: 'PSRAM (N16R8)', 37: 'PSRAM (N16R8)', 43: 'UART0 TX (CH343, ROM-napló)', 44: 'UART0 RX (a CH343 hajtja)' },
      adc: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
      strapping: [0, 3, 45, 46],
      safeOut: [45, 46],   // a hordozólapon 47 kΩ-os bázis-lehúzó: kimenetként biztonságos
      notes: { 1: 'gyors bemenet (H11L1)', 2: 'gyors bemenet (H11L1)', 10: 'gyors bemenet (H11L1)', 11: 'gyors bemenet (H11L1)', 4: 'PTO-képes', 5: 'PTO-képes', 6: 'PTO-képes', 7: 'PTO-képes', 21: 'I2C SDA', 47: 'I2C SCL' },
      pins: [
        ...[1, 2, 10, 11, 12, 13, 14, 38, 39, 40, 41, 42, 8, 3].map((g, i) => ({ addr: `%I${i >> 3}.${i & 7}`, kind: 'DI', gpio: g, invert: true, pullup: true, comment: i < 4 ? '24 V-os bemenet – gyors (H11L1)' : '24 V-os bemenet' })),
        ...[4, 5, 6, 7, 15, 16, 17, 18, 45, 46].map((g, i) => ({ addr: `%Q${i >> 3}.${i & 7}`, kind: 'DO', gpio: g, invert: false, pullup: false, comment: i < 4 ? '24 V-os kimenet (impulzuskimenet-képes)' : '24 V-os kimenet' })),
        ...[0, 1, 2, 3].map((ch) => ({ addr: '%IW' + (2 + ch * 2), kind: 'AIX', ads: 0x48, ch, gain: 100, offsetMv: 0, comment: `AI${ch} 0–10 V (ADS1115)` })),
        { addr: '', kind: 'PFAIL', gpio: 9, invert: false, pullup: false, comment: 'Tápkimaradás-érzékelő' },
        { addr: '', kind: 'STATUS', gpio: 48, invert: false, pullup: false, comment: 'RGB LED: RUN zöld, STOP sárga, hiba piros' },
      ],
    },
    'esp32c3-supermini': {
      name: 'ESP32-C3 SuperMini', chip: 'ESP32-C3',
      gpios: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 20, 21],
      reserved: { 18: 'USB D-', 19: 'USB D+', 11: 'Flash', 12: 'Flash', 13: 'Flash', 14: 'Flash', 15: 'Flash', 16: 'Flash', 17: 'Flash' },
      adc: [0, 1, 2, 3, 4],
      strapping: [2, 8, 9],
      safeOut: [8],
      pins: [
        { addr: '%I0.0', kind: 'DI', gpio: 9, invert: true, pullup: true, comment: 'BOOT gomb a lapon' },
        { addr: '%I0.1', kind: 'DI', gpio: 5, invert: true, pullup: true, comment: 'GND-re kötve = 1' },
        { addr: '%I0.2', kind: 'DI', gpio: 6, invert: true, pullup: true, comment: 'GND-re kötve = 1' },
        { addr: '%Q0.0', kind: 'DO', gpio: 8, invert: true, pullup: false, comment: 'Kék LED a lapon (alacsony szinten világít)' },
        { addr: '%Q0.1', kind: 'DO', gpio: 7, invert: false, pullup: false, comment: '' },
        { addr: '%IW2', kind: 'AI', gpio: 0, invert: false, pullup: false, comment: 'Analóg 0..3,3 V -> 0..27648' },
      ],
    },
  };

  // ------------------------------------------------------------------
  // Operandusok értelmezése
  // ------------------------------------------------------------------
  function parseTime(s) {
    // T#1h2m3s500ms, T#5s, T#-2s, TIME#..
    const m = /^(?:T|TIME)#(-)?(.+)$/i.exec(s);
    if (!m) return null;
    let rest = m[2].replace(/_/g, '');
    let total = 0;
    const re = /(\d+(?:[.,]\d+)?)(ms|d|h|m|s)/iy;
    let pos = 0;
    let any = false;
    while (pos < rest.length) {
      re.lastIndex = pos;
      const r = re.exec(rest);
      if (!r) return null;
      const v = parseFloat(r[1].replace(',', '.'));
      const u = r[2].toLowerCase();
      total += v * { ms: 1, s: 1000, m: 60000, h: 3600000, d: 86400000 }[u];
      pos = re.lastIndex;
      any = true;
    }
    if (!any) return null;
    total = Math.round(total);
    if (m[1]) total = -total;
    if (total > 2147483647 || total < -2147483648) return null;
    return total;
  }

  // "2s", "500ms", "1m30s", "1,5s", "-2s" – T# nélküli időtartam
  function isBareDuration(s) { return /^-?(\d+(?:[.,]\d+)?(ms|d|h|m|s))+$/i.test(String(s).replace(/_/g, '')); }

  function formatTime(ms) {
    ms = Math.trunc(ms);
    if (ms === 0) return 'T#0ms';
    let s = ms < 0 ? '-' : '';
    let v = Math.abs(ms);
    const d = Math.floor(v / 86400000); v %= 86400000;
    const h = Math.floor(v / 3600000); v %= 3600000;
    const m = Math.floor(v / 60000); v %= 60000;
    const sec = Math.floor(v / 1000); v %= 1000;
    if (d) s += d + 'd';
    if (h) s += h + 'h';
    if (m) s += m + 'm';
    if (sec) s += sec + 's';
    if (v) s += v + 'ms';
    return 'T#' + s;
  }

  // Abszolút cím: %I0.0, %QB1, %MW10, %MD20, I0.0 ...
  function parseAddress(text) {
    const s = String(text || '').trim().toUpperCase();
    let d = /^%?DB(\d+)\.DBX(\d+)\.([0-7])$/.exec(s);
    if (d) return { db: +d[1], offset: +d[2], bit: +d[3], width: 0, text: `%DB${+d[1]}.DBX${+d[2]}.${+d[3]}` };
    d = /^%?DB(\d+)\.DB([BWD])(\d+)$/.exec(s);
    if (d) return { db: +d[1], offset: +d[3], bit: 0, width: { B: 1, W: 2, D: 4 }[d[2]], text: `%DB${+d[1]}.DB${d[2]}${+d[3]}` };
    let m = /^%?([IQM])(\d+)\.([0-7])$/.exec(s);
    if (m) return { area: AREA[m[1]], offset: +m[2], bit: +m[3], width: 0, text: '%' + m[1] + m[2] + '.' + m[3] };
    m = /^%?([IQM])([BWD])(\d+)$/.exec(s);
    if (m) {
      const width = { B: 1, W: 2, D: 4 }[m[2]];
      return { area: AREA[m[1]], offset: +m[3], bit: 0, width, text: '%' + m[1] + m[2] + m[3] };
    }
    return null;
  }

  const DEFAULT_TYPE_FOR_WIDTH = { 0: T.BOOL, 1: T.BYTE, 2: T.WORD, 4: T.DWORD };

  // él-e az RS485-port a fordítandó PLC-n (kézi Modbus, hálózati eszköz, PUT/GET vagy slave mód)
  const masterRtu = (ctx, dev) => !!((ctx && ((ctx.fieldItems || []).length || (ctx.pgConns || []).some((c) => c.kind === 1))) || mbServerOf(dev).rtu);
  function checkAddrRange(a) {
    if (a.db !== undefined) return true;
    const size = AREA_SIZE[a.area];
    const w = a.width || 1;
    return a.offset + w <= size;
  }

  // Változótábla -> szótár
  function buildSymbols(tags) {
    const map = new Map();
    const errors = [];
    (tags || []).forEach((tg, i) => {
      const name = String(tg.name || '').trim();
      if (!name) return;
      const key = name.toLowerCase();
      const type = TYPE_BY_NAME[tg.type];
      const a = parseAddress(tg.addr);
      if (map.has(key)) errors.push({ where: 'tag', index: i, msg: `A(z) "${name}" változónév többször szerepel.` });
      if (!type) { errors.push({ where: 'tag', index: i, msg: `"${name}": ismeretlen adattípus (${tg.type}).` }); return; }
      if (!a || a.db !== undefined) { errors.push({ where: 'tag', index: i, msg: `"${name}": érvénytelen cím (${tg.addr || 'üres'}). DB-változót a DB-ben adj meg.` }); return; }
      if (type === T.STRING) { errors.push({ where: 'tag', index: i, msg: `"${name}": String típusú PLC-változó nem lehet – a szöveget DB-ben (vagy FB Static részében) tárold.` }); return; }
      const need = TYPE_SIZE[type];
      // LReal: duplaszó-cím (%MD), de 8 bájtot foglal (mint az ipari szerkesztőben)
      if (type === T.LREAL && a.width === 4) {
        if (!checkAddrRange({ area: a.area, offset: a.offset, width: 8 })) { errors.push({ where: 'tag', index: i, msg: `"${name}": a cím kívül esik a memóriaterületen (az LReal 8 bájt).` }); return; }
        map.set(key, { name, type, area: a.area, offset: a.offset, bit: a.bit, addr: a.text, comment: tg.comment || '' });
        return;
      }
      if (need !== a.width) {
        const hint = type === T.BOOL ? 'bitcím kell, pl. %M0.0' : type === T.LREAL ? 'duplaszó-cím kell (8 bájtot foglal), pl. %MD0' : need === 1 ? 'bájtcím kell, pl. %MB0' : need === 2 ? 'szócím kell, pl. %MW0' : 'duplaszó-cím kell, pl. %MD0';
        errors.push({ where: 'tag', index: i, msg: `"${name}" (${tg.type}): a cím nem illik a típushoz – ${hint}.` });
        return;
      }
      if (!checkAddrRange(a)) { errors.push({ where: 'tag', index: i, msg: `"${name}": a cím kívül esik a memóriaterületen.` }); return; }
      map.set(key, { name, type, area: a.area, offset: a.offset, bit: a.bit, addr: a.text, comment: tg.comment || '' });
    });
    return { map, errors };
  }

  // ------------------------------------------------------------------
  // Típusos állandók (TIA): SINT#-5, USINT#200, UINT#60000, UDINT#4000000000, INT#, DINT#, LREAL#1.5, REAL#,
  // CHAR#'A' / 'A' / CHAR#65, D#2024-01-31 / DATE#, TOD#12:30:15.250 / TIME_OF_DAY#
  // A Date a napok száma 1990-01-01 óta (UInt), a Time_Of_Day az éjfél óta eltelt ms (UDInt) – mint az S7-ben.
  // ------------------------------------------------------------------
  const DATE_EPOCH = Date.UTC(1990, 0, 1);
  function parseDateText(t) {
    const m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(String(t).trim());
    if (!m) return null;
    const y = +m[1], mo = +m[2], d = +m[3];
    const ms = Date.UTC(y, mo - 1, d);
    const dt = new Date(ms);
    if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null;
    const n = Math.round((ms - DATE_EPOCH) / 86400000);
    return n >= 0 && n <= 65378 ? n : null;
  }
  function formatDate(n) { const d = new Date(DATE_EPOCH + (n >>> 0) * 86400000); return 'D#' + d.getUTCFullYear() + '-' + String(d.getUTCMonth() + 1).padStart(2, '0') + '-' + String(d.getUTCDate()).padStart(2, '0'); }
  function parseTodText(t) {
    const m = /^(\d{1,2}):(\d{1,2})(?::(\d{1,2})(?:\.(\d{1,3}))?)?$/.exec(String(t).trim());
    if (!m) return null;
    const h = +m[1], mi = +m[2], se = +(m[3] || 0), ms = m[4] ? +(m[4] + '00').slice(0, 3) : 0;
    if (h > 23 || mi > 59 || se > 59) return null;
    return ((h * 60 + mi) * 60 + se) * 1000 + ms;
  }
  function formatTod(v) {
    v = v >>> 0;
    const ms = v % 1000, s = Math.floor(v / 1000) % 60, mi = Math.floor(v / 60000) % 60, h = Math.floor(v / 3600000);
    return 'TOD#' + String(h).padStart(2, '0') + ':' + String(mi).padStart(2, '0') + ':' + String(s).padStart(2, '0') + '.' + String(ms).padStart(3, '0');
  }
  // ------------------------------------------------------------------
  // Dátum és idő (Studio 0.14.0, fw 0.12.0) – a C++ VM (tplc_vm.h, tm::) bitre azonos párja; csak egész műveletek.
  // DTL: YEAR UInt, MONTH, DAY, WEEKDAY (1 = vasárnap), HOUR, MINUTE, SECOND USInt, NANOSECOND UDInt (12 bájt, big-endian).
  // Belül: napok 1970-01-01 óta + ms a napon belül (így a double is pontos marad).
  // ------------------------------------------------------------------
  const DTL_T = 20;                  // a doboz dt-bájtja DTL-nél (= T.STRUCT kódja)
  const DAY_MS = 86400000;
  const DATE_DAYS0 = 7305;           // 1990-01-01 napja 1970-től
  const CLOCK_DEFAULT_UTC = 1325376000000;   // beállítatlan óra: 2012-01-01 00:00:00 UTC
  const idiv = (a, b) => Math.floor(a / b);
  const imod = (a, b) => a - Math.floor(a / b) * b;
  function daysFromCivil(y, m, d) {
    y -= m <= 2 ? 1 : 0;
    const era = idiv(y, 400), yoe = y - era * 400;
    const doy = idiv(153 * (m + (m > 2 ? -3 : 9)) + 2, 5) + d - 1;
    const doe = yoe * 365 + idiv(yoe, 4) - idiv(yoe, 100) + doy;
    return era * 146097 + doe - 719468;
  }
  function civilFromDays(z) {
    z += 719468;
    const era = idiv(z, 146097), doe = z - era * 146097;
    const yoe = idiv(doe - idiv(doe, 1460) + idiv(doe, 36524) - idiv(doe, 146096), 365);
    const doy = doe - (365 * yoe + idiv(yoe, 4) - idiv(yoe, 100));
    const mp = idiv(5 * doy + 2, 153);
    const d = doy - idiv(153 * mp + 2, 5) + 1, m = mp < 10 ? mp + 3 : mp - 9;
    return [yoe + era * 400 + (m <= 2 ? 1 : 0), m, d];
  }
  const monthDays = (y, m) => (m === 2 ? ((y % 4 === 0 && y % 100 !== 0) || y % 400 === 0 ? 29 : 28) : [31, 0, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1]);
  // DTL bájtjai → { days, ms, ns (a ms alatti rész) } vagy hibakód (1 év … 7 nanoszekundum – a WR_SYS_T 16#8081..8087-e)
  function dtlDecode(b) {
    const y = (b[0] << 8) | b[1], mo = b[2], d = b[3], h = b[5], mi = b[6], se = b[7];
    const ns = ((b[8] << 24) | (b[9] << 16) | (b[10] << 8) | b[11]) >>> 0;
    if (y < 1970 || y > 2262) return 1;
    if (mo < 1 || mo > 12) return 2;
    if (d < 1 || d > monthDays(y, mo)) return 3;
    if (h > 23) return 4;
    if (mi > 59) return 5;
    if (se > 59) return 6;
    if (ns > 999999999) return 7;
    return { days: daysFromCivil(y, mo, d), ms: ((h * 60 + mi) * 60 + se) * 1000 + Math.floor(ns / 1000000), ns: ns % 1000000 };
  }
  // napok + ms (+ ms alatti ns) → DTL bájtjai; null, ha kívül esik (1970..2262)
  function dtlEncode(days, ms, ns) {
    days += idiv(ms, DAY_MS); ms = imod(ms, DAY_MS);
    const [y, mo, d] = civilFromDays(days);
    if (y < 1970 || y > 2262) return null;
    const n = (ms % 1000) * 1000000 + (ns || 0);
    const s = Math.floor(ms / 1000);
    return [y >> 8, y & 255, mo, d, imod(days + 4, 7) + 1, Math.floor(s / 3600), Math.floor(s / 60) % 60, s % 60, (n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
  }
  function parseDtlLiteral(t) {
    const m = /^DTL#(\d{4})-(\d{1,2})-(\d{1,2})(?:-(\d{1,2}):(\d{1,2})(?::(\d{1,2})(?:\.(\d{1,9}))?)?)?$/i.exec(String(t).trim());
    if (!m) return null;
    const y = +m[1], ns = m[7] ? +(m[7] + '00000000').slice(0, 9) : 0;
    const b = [y >> 8, y & 255, +m[2], +m[3], 0, +(m[4] || 0), +(m[5] || 0), +(m[6] || 0), (ns >>> 24) & 255, (ns >>> 16) & 255, (ns >>> 8) & 255, ns & 255];
    const r = dtlDecode(b);
    if (typeof r === 'number') return null;
    b[4] = imod(r.days + 4, 7) + 1;
    return b;
  }
  function formatDtl(b) {
    if (!b || b.length < 12) return '';
    const p2 = (v) => String(v).padStart(2, '0');
    const ns = ((b[8] << 24) | (b[9] << 16) | (b[10] << 8) | b[11]) >>> 0;
    return `DTL#${(b[0] << 8) | b[1]}-${p2(b[2])}-${p2(b[3])}-${p2(b[5])}:${p2(b[6])}:${p2(b[7])}` + (ns ? '.' + String(ns).padStart(9, '0').replace(/0+$/, '') : '');
  }
  // T_CONV: megengedett átalakítások
  function tConvOk(a, b) {
    const num = (t) => t === T.DINT || t === T.INT || t === T.UDINT;
    if (a === b) return a !== DTL_T;
    if (a === T.TIME) return num(b);
    if (b === T.TIME) return num(a);
    if (a === T.DATE || a === T.TOD) return num(b) || (a === T.DATE && b === DTL_T);
    if (b === T.DATE || b === T.TOD) return num(a) || a === DTL_T;
    return false;
  }
  // Időzóna (TIA: Eszközkonfiguráció → Pontos idő): eltolás percben, nyári idő szabálya (hónap, hét 1..5 – 5 = utolsó –,
  // a hét napja 1 = vasárnap, óra, perc). A kezdés helyi téli, a vége helyi nyári időben. Alap: UTC+1, márc. utolsó vasárnap 2:00 – okt. utolsó vasárnap 3:00.
  const TZ_DEFAULT = { off: 60, dst: true, dstOff: 60, start: [3, 5, 1, 2, 0], end: [10, 5, 1, 3, 0] };
  function tzRuleDay(y, r) {
    const m = r[0], t = r[2] - 1;
    if (r[1] >= 5) {
      const dl = daysFromCivil(y, m, monthDays(y, m));
      return dl - imod(imod(dl + 4, 7) - t, 7);
    }
    const d1 = daysFromCivil(y, m, 1);
    return d1 + imod(t - imod(d1 + 4, 7), 7) + (r[1] - 1) * 7;
  }
  // nyári idő van-e az adott UTC-időpontban (ms)
  function tzIsDst(tz, utc) {
    if (!tz.dst) return false;
    const off = tz.off * 60000;
    const y = civilFromDays(idiv(utc + off, DAY_MS))[0];
    const at = (r, extra) => tzRuleDay(y, r) * DAY_MS + (r[3] * 60 + r[4]) * 60000 - off - extra;
    const s0 = at(tz.start, 0), e0 = at(tz.end, tz.dstOff * 60000);
    return s0 < e0 ? utc >= s0 && utc < e0 : utc >= s0 || utc < e0;
  }
  const tzLocal = (tz, utc) => utc + tz.off * 60000 + (tzIsDst(tz, utc) ? tz.dstOff * 60000 : 0);
  // String-állandó tartalma → bájtok (Latin-1; $-jelölés)
  function parseStringText(t) {
    const out = [];
    for (let i = 0; i < t.length; i++) {
      const ch = t[i];
      if (ch === "'") { if (t[i + 1] === "'") { out.push(39); i++; continue; } return null; }
      if (ch === '$') {
        const n = t[i + 1];
        if (n === undefined) return null;
        if (/[0-9A-F]/i.test(n) && /[0-9A-F]/i.test(t[i + 2] || '')) { out.push(parseInt(t.substr(i + 1, 2), 16)); i += 2; continue; }
        const map = { "'": 39, '$': 36, N: 10, n: 10, L: 10, l: 10, R: 13, r: 13, T: 9, t: 9, P: 12, p: 12 };
        if (map[n] === undefined) return null;
        out.push(map[n]); i++; continue;
      }
      const c = ch.charCodeAt(0);
      if (c > 255) return null;
      out.push(c);
    }
    return out;
  }
  function formatString(bytes) {
    let r = "'";
    for (const c of bytes) r += c === 39 ? "$'" : c === 36 ? '$$' : c >= 32 && c < 127 || c >= 160 ? String.fromCharCode(c) : '$' + c.toString(16).toUpperCase().padStart(2, '0');
    return r + "'";
  }
  function formatChar(v) { v &= 0xFF; return v >= 32 && v < 127 && v !== 39 ? "'" + String.fromCharCode(v) + "'" : v === 39 ? "'$''" : "'$" + v.toString(16).toUpperCase().padStart(2, '0') + "'"; }
  function parseCharText(t) {
    t = String(t).trim();
    let m = /^'(.)'$/.exec(t);
    if (m) { const c = m[1].charCodeAt(0); return c <= 255 ? c : null; }
    m = /^'\$([0-9A-F]{2})'$/i.exec(t);
    if (m) return parseInt(m[1], 16);
    if (t === "'$''") return 39;
    if (/^\d+$/.test(t)) { const v = +t; return v <= 255 ? v : null; }
    return null;
  }
  const TYPED_INT = { SINT: T.SINT, USINT: T.USINT, INT: T.INT, UINT: T.UINT, DINT: T.DINT, UDINT: T.UDINT, BYTE: T.BYTE, WORD: T.WORD, DWORD: T.DWORD };
  function parseTypedLiteral(s) {
    // String-állandó: 'szöveg' (két vagy több karakter, vagy üres) / STRING#'…' – $-jelöléssel: $' $$ $N $L $R $T $hh
    {
      const sm = /^(?:STRING#)?'((?:[^'$]|\$[^]|'')*)'$/i.exec(s);
      if (sm && (/^STRING#/i.test(s) || parseCharText(s) === null)) {
        const bytes = parseStringText(sm[1]);
        if (!bytes) return { error: `Érvénytelen szövegállandó (csak egybájtos karakterek, $-jelölés: $' $$ $N $R $T $hh): ${s}` };
        if (bytes.length > 254) return { error: 'A szövegállandó legfeljebb 254 karakter lehet.' };
        return { kind: 'const', type: T.STRING, value: bytes.length, bytes, text: s };
      }
    }
    let m = /^'.'$|^'\$[0-9A-F]{2}'$|^'\$''$/i.exec(s);
    if (m) { const v = parseCharText(s); return v === null ? { error: `Érvénytelen karakter: ${s}` } : { kind: 'const', type: T.CHAR, value: v }; }
    m = /^([A-Z_]+)#(.+)$/i.exec(s);
    if (!m) return null;
    const pfx = m[1].toUpperCase(), body = m[2].trim();
    if (pfx === 'CHAR') { const v = parseCharText(body); return v === null ? { error: `Érvénytelen karakter: ${s}` } : { kind: 'const', type: T.CHAR, value: v }; }
    if (pfx === 'D' || pfx === 'DATE') { const v = parseDateText(body); return v === null ? { error: `Érvénytelen dátum (D#1990-01-01 … D#2168-12-31): ${s}` } : { kind: 'const', type: T.DATE, value: v }; }
    if (pfx === 'TOD' || pfx === 'TIME_OF_DAY') { const v = parseTodText(body); return v === null ? { error: `Érvénytelen napszak (TOD#óó:pp:mm.ezr): ${s}` } : { kind: 'const', type: T.TOD, value: v }; }
    if (pfx === 'LREAL' || pfx === 'REAL') {
      if (!/^[+-]?(\d+[.,]\d*|[.,]\d+|\d+)(E[+-]?\d+)?$/i.test(body)) return { error: `Érvénytelen valós állandó: ${s}` };
      const x = parseFloat(body.replace(',', '.'));
      return pfx === 'LREAL' ? { kind: 'const', type: T.LREAL, value: x, exact: x } : { kind: 'const', type: T.REAL, value: Math.fround(x), exact: x };
    }
    if (TYPED_INT[pfx] !== undefined && /^[+-]?\d+$/.test(body)) {
      const t = TYPED_INT[pfx], v = parseInt(body, 10);
      if (!constFits(t, v) && !(isBitString(t) && v < 0)) return { error: `Az állandó nem fér el ${TYPE_NAME[t]} típusban: ${s}` };
      return { kind: 'const', type: t, value: v, typed: true };
    }
    return null;
  }

  // Operandus szöveg -> {kind:'mem'|'const', type, area, offset, bit, value} vagy {error}
  // Tömbelem (0.5.9): "DB".A[3] / #A[3] → az elem statikus címe; "DB".A[#i] → dyn: true, index: operandus (OP_IDX)
  function parseOperand(text, symbols) {
    const s = String(text == null ? '' : text).trim();
    let br = -1, inQ = false;
    for (let i = 0; i < s.length; i++) {
      const ch = s[i];
      if (ch === '"') inQ = !inQ;
      else if (ch === '[' && !inQ) { br = i; break; }
    }
    if (br <= 0) {
      const o = parseOperandRaw(s, symbols);
      if (o.arr) return { error: `${o.sym} tömb – adj meg indexet, pl. ${o.sym}[${o.arr.lo}]` };
      return o;
    }
    const base = parseOperandRaw(s.slice(0, br).trim(), symbols);
    if (base.error) return base;
    if (!base.arr) return { error: `${base.sym || base.tag || s.slice(0, br)} nem tömb – nem indexelhető.` };
    // út a tömb után: [index] és .Tag részek (struktúratömb eleme, tagja, a tag tömbje …)
    let cur = { area: base.area, offset: base.offset, bit: base.bit || 0, type: base.type, arr: base.arr, st: base.st, sd: base.sd, rel: base.rel, sym: base.sym };
    let dynInfo = null, constIdx = null, pos = br;
    while (pos < s.length) {
      if (s[pos] === '[') {
        const end = s.indexOf(']', pos);
        if (end < 0) return { error: `Nem értelmezhető operandus: ${s}` };
        const it = s.slice(pos + 1, end).trim();
        pos = end + 1;
        if (!it) return { error: `Hiányzó tömbindex: ${s}` };
        if (/\[/.test(it)) return { error: 'Tömbindexben nem lehet újabb tömbelem.' };
        if (!cur.arr) return { error: `${cur.sym} nem tömb – nem indexelhető.` };
        const a = cur.arr;
        if (/^[+-]?\d+$/.test(it)) {
          const i = parseInt(it, 10);
          if (i < a.lo || i > a.hi) return { error: `Az index (${i}) kívül esik a tömb tartományán: ${cur.sym}[${a.lo}..${a.hi}]` };
          const el = cur.st || cur.sd;
          const ea = arrayElemAddr(cur.offset, cur.bit, cur.type, a, i, el);
          const er = cur.rel !== undefined ? arrayElemAddr(cur.rel, cur.bit, cur.type, a, i, el) : null;
          cur = { area: cur.area, offset: ea.off, bit: ea.bit, type: cur.type, st: cur.st, sd: cur.sd, rel: er ? er.off : undefined, sym: `${cur.sym}[${i}]`,
            dynOff: cur.dynOff !== undefined ? cur.dynOff + (i - a.lo) * arrayStrideBits(cur.type, el) : undefined };
          if (!dynInfo) constIdx = { elemOf: { area: base.area, offset: base.offset, bit: base.bit, type: base.type, arr: base.arr }, index: i, single: true };
          else constIdx = null;
          continue;
        }
        if (dynInfo) return { error: 'Egy operandusban csak egy változó indexű tömbhivatkozás lehet.' };
        const ix = parseOperandRaw(it, symbols);
        if (ix.error) return { error: `Tömbindex: ${ix.error}`, unknownTag: ix.unknownTag, unknownLocal: ix.unknownLocal };
        if (ix.arr) return { error: 'Tömbindexben nem lehet tömb.' };
        if (ix.kind !== 'mem' || [T.BYTE, T.WORD, T.DWORD, T.INT, T.DINT, T.SINT, T.USINT, T.UINT, T.UDINT].indexOf(ix.type) < 0) return { error: `A tömbindex egész típusú változó legyen (Int, DInt, Byte, Word, DWord…): ${it}` };
        const stride = arrayStrideBits(cur.type, cur.st || cur.sd);
        if (stride > 255) return { error: `Változó index csak legfeljebb 31 bájtos tömbelemnél lehet (${cur.sym}: ${stride / 8} bájt) – használj állandó indexet.` };
        dynInfo = { area: cur.area, offset: cur.offset, bit: cur.bit, arr: a, stride, index: ix, ixText: ix.sym || ix.tag || ix.addr };
        cur = { area: cur.area, offset: cur.offset, bit: cur.bit, type: cur.type, st: cur.st, sd: cur.sd, sym: `${cur.sym}[${dynInfo.ixText}]`, dynOff: 0 };
        constIdx = null;
        continue;
      }
      if (s[pos] === '.') {
        const m = /^\.(?:"([^"]+)"|([A-Za-z_áéíóöőúüűÁÉÍÓÖŐÚÜŰ][\wáéíóöőúüűÁÉÍÓÖŐÚÜŰ]*))/.exec(s.slice(pos));
        if (!m) return { error: `Nem értelmezhető operandus: ${s}` };
        pos += m[0].length;
        const nm = m[1] || m[2];
        if (!cur.st) return { error: `${cur.sym} nem struktúra – nincs ${nm} tagja.` };
        if (cur.arr) return { error: `${cur.sym} tömb – adj meg indexet, pl. ${cur.sym}[${cur.arr.lo}]` };
        const mm = cur.st.members.find((x) => x.name.toLowerCase() === nm.toLowerCase());
        if (!mm) return { error: `${cur.sym} (${cur.st.name}) típusban nincs ilyen tag: ${nm}` };
        const bp = cur.offset * 8 + (cur.bit || 0) + mm.off * 8 + (mm.bit || 0);
        cur = { area: cur.area, offset: bp >> 3, bit: bp & 7, type: mm.type, arr: mm.arr, st: mm.st, sd: mm.sd, rel: cur.rel !== undefined ? cur.rel + mm.off : undefined, sym: `${cur.sym}.${mm.name}`, dynOff: cur.dynOff !== undefined ? cur.dynOff + mm.off * 8 + (mm.bit || 0) : undefined };
        constIdx = null;
        continue;
      }
      return { error: `Nem értelmezhető operandus: ${s}` };
    }
    if (cur.arr) return { error: `${cur.sym} tömb – adj meg indexet, pl. ${cur.sym}[${cur.arr.lo}]` };
    const common = { kind: 'mem', type: cur.type, area: base.area, local: base.local, section: base.section, db: base.db, sym: cur.sym };
    if (cur.st) common.st = cur.st;
    if (cur.sd) common.sd = cur.sd;
    if (dynInfo) {
      // változó index: az elem (és a tagja) címe a VM-ben áll elő (OP_IDX); a tag eltolása az elemen belül
      const bp = dynInfo.offset * 8 + (dynInfo.bit || 0) + (cur.dynOff || 0);
      const elemOf = { area: dynInfo.area, offset: bp >> 3, bit: bp & 7, type: cur.type, arr: dynInfo.arr };
      if (dynInfo.stride !== arrayStrideBits(cur.type)) elemOf.strideBits = dynInfo.stride;
      return Object.assign(common, { offset: elemOf.offset, bit: elemOf.bit, addr: '', dyn: true, index: dynInfo.index, elemOf });
    }
    const addr = base.db !== undefined && cur.rel !== undefined && !cur.st && !cur.sd ? dbAddrText(base.db, cur.rel, cur.bit, cur.type) : '';
    const out = Object.assign(common, { offset: cur.offset, bit: cur.bit, addr });
    // egyszerű (nem struktúra) tömbelem: a blokkmásolás a tömbhatárt ellenőrzi
    if (constIdx && constIdx.single && !base.st && !base.sd) Object.assign(out, { elemOf: constIdx.elemOf, index: constIdx.index });
    return out;
  }
  function parseOperandRaw(text, symbols) {
    let s = String(text == null ? '' : text).trim();
    if (!s) return { error: 'Hiányzó operandus' };
    // Lokális változó (#Név)
    let lm = /^#"?([A-Za-z_áéíóöőúüűÁÉÍÓÖŐÚÜŰ][\wáéíóöőúüűÁÉÍÓÖŐÚÜŰ]*)"?$/.exec(s);
    // a blokk saját időzítő/számláló példányának tagja: #Példány.Q
    const lim = /^#"?([A-Za-z_áéíóöőúüűÁÉÍÓÖŐÚÜŰ][\wáéíóöőúüűÁÉÍÓÖŐÚÜŰ]*)"?\.([A-Za-z]+)$/.exec(s);
    if (lim) {
      const r = instMember(symbols, lim[1], lim[2]);
      if (r) return r;
      if (!(symbols && symbols.locals && symbols.locals.get(lim[1].toLowerCase()))) return { error: `Ismeretlen példány: #${lim[1]}` };
    }
    // struktúra tagja: #Motor.Speed, #Motor.T.YEAR (a lapított lokális nevek)
    const lpm = /^#("?)([A-Za-z_áéíóöőúüűÁÉÍÓÖŐÚÜŰ][\wáéíóöőúüűÁÉÍÓÖŐÚÜŰ]*)\1((?:\.(?:[A-Za-z_áéíóöőúüűÁÉÍÓÖŐÚÜŰ][\wáéíóöőúüűÁÉÍÓÖŐÚÜŰ]*|"[^"]+"))+)$/.exec(s);
    if (lpm && !lm) {
      const path = lpm[2] + lpm[3].replace(/"/g, '');
      const loc = symbols && symbols.locals && symbols.locals.get(path.toLowerCase());
      if (!loc) {
        const head = symbols && symbols.locals && symbols.locals.get(lpm[2].toLowerCase());
        if (!head) return { error: `Ismeretlen lokális változó: #${lpm[2]}`, unknownLocal: lpm[2] };
        return { error: head.st ? `#${path}: nincs ilyen tag a(z) ${head.st.name} típusban.` : `#${lpm[2]} nem struktúra – nincs tagja.` };
      }
      return { kind: 'mem', type: loc.type, area: loc.area, offset: loc.offset, bit: loc.bit, sym: '#' + loc.name, addr: '', local: true, section: loc.section, arr: loc.arr, st: loc.st, sd: loc.sd };
    }
    if (lm) {
      const loc = symbols && symbols.locals && symbols.locals.get(lm[1].toLowerCase());
      if (!loc) return { error: `Ismeretlen lokális változó: #${lm[1]}`, unknownLocal: lm[1] };
      return { kind: 'mem', type: loc.type, area: loc.area, offset: loc.offset, bit: loc.bit, sym: '#' + loc.name, addr: '', local: true, section: loc.section, arr: loc.arr, st: loc.st, sd: loc.sd };
    }
    // DB változó: "DB".Valtozo, struktúra tagja: "DB".Motor.Speed
    let dm = /^"([^"]+)"\.((?:"[^"]+"|[A-Za-z_áéíóöőúüűÁÉÍÓÖŐÚÜŰ][\wáéíóöőúüűÁÉÍÓÖŐÚÜŰ]*)(?:\.(?:"[^"]+"|[A-Za-z_áéíóöőúüűÁÉÍÓÖŐÚÜŰ][\wáéíóöőúüűÁÉÍÓÖŐÚÜŰ]*))*)$/.exec(s);
    if (dm) {
      const db = symbols && symbols.dbs && symbols.dbs.get(dm[1].toLowerCase());
      const vn = dm[2].replace(/"/g, '');
      if (!db) return instMember(symbols, dm[1], vn) || { error: `Ismeretlen adatblokk vagy példány: "${dm[1]}"` };
      const v = db.vars.get(vn.toLowerCase());
      if (!v) {
        if (vn.indexOf('.') > 0) {
          const segs = vn.split('.'), last = segs.pop(), pre = db.vars.get(segs.join('.').toLowerCase());
          if (pre && pre.st && !pre.arr) return { error: `"${db.name}".${pre.name} (${pre.st.name}) típusban nincs ilyen tag: ${last}` };
          if (pre && pre.arr) return { error: `"${db.name}".${pre.name} tömb – adj meg indexet, pl. "${db.name}".${pre.name}[${pre.arr.lo}].${last}` };
          if (pre) return { error: `"${db.name}".${pre.name} nem struktúra – nincs tagja.` };
        }
        return { error: `A(z) "${db.name}" DB-ben nincs ilyen változó: ${vn}` };
      }
      return { kind: 'mem', type: v.type, area: AREA.D, offset: v.abs, bit: v.bit, sym: `"${db.name}".${v.name}`, addr: v.arr || v.st || v.sd ? '' : dbAddrText(db.num, v.rel, v.bit, v.type), db: db.num, rel: v.rel, arr: v.arr, st: v.st, sd: v.sd };
    }
    // Változó idézőjelben
    let q = /^"(.+)"$/.exec(s);
    if (q) {
      const sym = symbols && symbols.map.get(q[1].trim().toLowerCase());
      const hc = !sym && symbols && symbols.hw && symbols.hw.get(q[1].trim().toLowerCase());
      if (hc) return { kind: 'const', type: T.UINT, value: hc.id, hw: hc };
      if (!sym && /~IO$/i.test(q[1].trim())) return { error: `Nincs ilyen rendszerállandó: "${q[1]}" – ehhez a PLC-hez nincs ilyen nevű terepi eszköz kötve.` };
      if (!sym) return { error: `Ismeretlen változó: "${q[1]}"`, unknownTag: q[1] };
      return { kind: 'mem', type: sym.type, area: sym.area, offset: sym.offset, bit: sym.bit, tag: sym.name, addr: sym.addr };
    }
    const up = s.toUpperCase();
    if (up === 'TRUE' || up === 'FALSE') return { kind: 'const', type: T.BOOL, value: up === 'TRUE' ? 1 : 0 };
    { const tl = parseTypedLiteral(s); if (tl) return tl; }
    if (/^(T|TIME)#/i.test(s)) {
      const v = parseTime(s);
      if (v === null) return { error: `Érvénytelen időállandó: ${s}` };
      return { kind: 'const', type: T.TIME, value: v };
    }
    let m = /^(?:(W|DW|B)#)?16#([0-9A-F_]+)$/i.exec(s);
    if (m) {
      const v = parseInt(m[2].replace(/_/g, ''), 16);
      if (!(v <= 0xFFFFFFFF)) return { error: `Túl nagy hexa állandó: ${s}` };
      return { kind: 'const', type: v > 0xFFFF ? T.DWORD : T.WORD, value: v };
    }
    m = /^2#([01_]+)$/.exec(s);
    if (m) {
      const v = parseInt(m[1].replace(/_/g, ''), 2);
      if (!(v <= 0xFFFFFFFF)) return { error: `Túl nagy bináris állandó: ${s}` };
      return { kind: 'const', type: v > 0xFFFF ? T.DWORD : T.WORD, value: v };
    }
    if (/^[+-]?\d+$/.test(s)) {
      const v = parseInt(s, 10);
      if (v < -2147483648 || v > 4294967295) return { error: `Túl nagy egész szám: ${s}` };
      return { kind: 'const', type: v > 2147483647 ? T.UDINT : (v < -32768 || v > 32767) ? T.DINT : T.INT, value: v };
    }
    // tizedesvessző is elfogadott (2,5 = 2.5); az exact a pontos (LReal) érték
    if (/^[+-]?(\d+[.,]\d*|[.,]\d+|\d+)(E[+-]?\d+)?$/i.test(s)) {
      const x = parseFloat(s.replace(',', '.'));
      return { kind: 'const', type: T.REAL, value: Math.fround(x), exact: x };
    }
    // időtartam T# nélkül: 2s, 500ms, 1m30s, 1,5s
    if (isBareDuration(s)) {
      const v = parseTime('T#' + s);
      if (v === null) return { error: `Érvénytelen időállandó: ${s}` };
      return { kind: 'const', type: T.TIME, value: v };
    }
    const a = parseAddress(s);
    if (a && a.db !== undefined) {
      const db = symbols && symbols.dbByNum && symbols.dbByNum.get(a.db);
      if (!db) return { error: `Nem létező adatblokk: DB${a.db}` };
      if (db.optimized) return { error: `A(z) "${db.name}" [DB${a.db}] optimalizált elérésű: csak szimbolikusan érhető el ("${db.name}".Változó). Abszolút címhez a DB tulajdonságaiban kapcsold ki az optimalizált elérést.` };
      if (a.offset + Math.max(1, a.width) > db.size) return { error: `A cím kívül esik a DB${a.db} méretén (${db.size} bájt): ${a.text}` };
      return { kind: 'mem', type: DEFAULT_TYPE_FOR_WIDTH[a.width], area: AREA.D, offset: db.base + a.offset, bit: a.bit, addr: a.text, absolute: true, db: a.db };
    }
    if (a) {
      if (!checkAddrRange(a)) return { error: `A cím kívül esik a memóriaterületen: ${a.text}` };
      return { kind: 'mem', type: DEFAULT_TYPE_FOR_WIDTH[a.width], area: a.area, offset: a.offset, bit: a.bit, addr: a.text, absolute: true };
    }
    if (/^[A-Za-z_áéíóöőúüűÁÉÍÓÖŐÚÜŰ][\wáéíóöőúüűÁÉÍÓÖŐÚÜŰ .-]*$/.test(s)) {
      const sym = symbols && symbols.map.get(s.toLowerCase());
      if (!sym) return { error: `Ismeretlen változó: "${s}"`, unknownTag: s };
      return { kind: 'mem', type: sym.type, area: sym.area, offset: sym.offset, bit: sym.bit, tag: sym.name, addr: sym.addr };
    }
    return { error: `Nem értelmezhető operandus: ${s}` };
  }

  // Időzítő / számláló / él-példány tagjai (csak olvasható): "IEC_Timer_0_DB".Q, .ET, .IN; számláló .CV, .Q/.QU/.QD, .CU, .CD;
  // R_TRIG/F_TRIG .Q, .CLK. A példány elrendezése a VM-ben: időzítő [0] ET, [12] jelzők (bit0 IN, bit1 Q);
  // számláló [0] CV (int32), [4] jelzők (bit0 CU, bit1 CD, bit2 QU, bit3 QD – fw 0.4.0); él [0] jelzők (bit0 CLK, bit1 Q)
  const INST_MEMBERS = { timer: 'Q, ET, IN', counter: 'CV, Q (CTU/CTD), QU, QD, CU, CD', trig: 'Q, CLK' };
  function instMember(symbols, name, member) {
    const key = String(name).toLowerCase();
    const ins = (symbols && symbols.insts && symbols.insts.get(key)) || (symbols && symbols.gInsts && symbols.gInsts.get(key));
    if (!ins) return null;
    const M = String(member).toUpperCase(), kind = ins.kind;
    let off = -1, type = T.BOOL, bit = 0, fw = false, group;
    if (TIMER_KINDS.indexOf(kind) >= 0) {
      group = 'timer';
      if (M === 'ET') { off = 0; type = T.TIME; } else if (M === 'Q') { off = 12; bit = 1; } else if (M === 'IN') { off = 12; bit = 0; }
    } else if (kind === 'CTU' || kind === 'CTD' || kind === 'CTUD') {
      group = 'counter';
      if (M === 'CV') { type = TYPE_BY_NAME[ins.dt] || T.INT; off = 4 - TYPE_SIZE[type]; }
      else if (M === 'CU') { off = 4; bit = 0; } else if (M === 'CD') { off = 4; bit = 1; }
      else if (M === 'QU' || (M === 'Q' && kind === 'CTU')) { off = 4; bit = 2; fw = true; }
      else if (M === 'QD' || (M === 'Q' && kind === 'CTD')) { off = 4; bit = 3; fw = true; }
    } else if (kind === 'R_TRIG' || kind === 'F_TRIG') {
      group = 'trig';
      if (M === 'CLK') { off = 0; bit = 0; } else if (M === 'Q') { off = 0; bit = 1; }
    }
    if (off < 0) return { error: `A(z) "${ins.name}" (${kind}) példánynak nincs ${member} tagja${group ? ' (elérhető: ' + INST_MEMBERS[group] + ')' : ''}.` };
    return { kind: 'mem', type, area: ins.rel ? AREA.DI : AREA.X, offset: ins.offset + off, bit, sym: `"${ins.name}".${M}`, addr: '', readOnly: true, instMember: true, fw040: fw };
  }

  function dbAddrText(num, off, bit, type) {
    const sz = TYPE_SIZE[type];
    if (sz === 0) return `%DB${num}.DBX${off}.${bit}`;
    return `%DB${num}.DB${{ 1: 'B', 2: 'W', 4: 'D' }[sz]}${off}`;
  }

  // Struktúrák (Studio 0.13.0): 'Struct' (a változó members listájával), PLC-adattípus ("Név", a PLC types listájából),
  // DTL (beépített). Az elrendezés S7 "standard": páros címen kezdődik, a mérete páros. → pt.st = { key, name, size, members }
  // A PLC-adattípusok jegyzéke a modulban (useTypes): a fordító és a felület az aktív PLC-é szerint állítja.
  const DTL_MEMBERS = [['YEAR', 'UInt', '1970'], ['MONTH', 'USInt', '1'], ['DAY', 'USInt', '1'], ['WEEKDAY', 'USInt', '5'], ['HOUR', 'USInt', '0'],
    ['MINUTE', 'USInt', '0'], ['SECOND', 'USInt', '0'], ['NANOSECOND', 'UDInt', '0']].map(([name, type, start]) => ({ name, type, start }));
  let curTypes = new Map(), curFbs = new Map();
  // FB-példány mérete (a rejtett időzítőkkel, élbitekkel) – a compileProject előzetes menete tölti, az FB-típusú Static ehhez igazodik
  const fbInstSizes = new Map();
  function useTypes(plc) {
    curTypes = new Map(); curFbs = new Map();
    for (const u of (plc && plc.types) || []) if (u && String(u.name || '').trim()) curTypes.set(String(u.name).trim().toLowerCase(), u);
    for (const b of (plc && plc.blocks) || []) if (b && b.type === 'FB' && String(b.name || '').trim()) curFbs.set(String(b.name).trim().toLowerCase(), b);
    stCache.clear();
    return curTypes;
  }
  const stCache = new Map();
  const UDT_RE = /^\s*"([^"]+)"\s*$/;
  // Rendszer-példánytípusok (Studio 0.16.0, TIA: IEC_TIMER, TON_TIME…, IEC_COUNTER…, R_TRIG, F_TRIG): a VM példány-elrendezése,
  // a tagok az ipari nevekkel. Időzítő [0] ET, [4]/[8] belső, [12] bit0 IN, bit1 Q, [16] PT (fw 0.14.0-tól; a rejtett, régi
  // példányban nincs). Számláló [0..3] CV (a típus szerint jobbra igazítva), [4] bit0 CU, bit1 CD, bit2 QU, bit3 QD. Él [0] bit0 CLK, bit1 Q.
  const SYS_TIMER_TYPES = { IEC_TIMER: '', TP_TIME: 'TP', TON_TIME: 'TON', TOF_TIME: 'TOF', TONR_TIME: 'TONR' };
  const SYS_COUNTER_TYPES = { IEC_SCOUNTER: 'SInt', IEC_USCOUNTER: 'USInt', IEC_COUNTER: 'Int', IEC_UCOUNTER: 'UInt', IEC_DCOUNTER: 'DInt', IEC_UDCOUNTER: 'UDInt' };
  const SYS_INST_RE = /^\s*(IEC_TIMER|TP_TIME|TON_TIME|TOF_TIME|TONR_TIME|IEC_SCOUNTER|IEC_USCOUNTER|IEC_COUNTER|IEC_UCOUNTER|IEC_DCOUNTER|IEC_UDCOUNTER|R_TRIG|F_TRIG)\s*$/i;
  const SYS_INST_NAMES = Object.keys(SYS_TIMER_TYPES).concat(Object.keys(SYS_COUNTER_TYPES), ['R_TRIG', 'F_TRIG']);
  function sysInstSt(name) {
    const N = String(name).trim().toUpperCase();
    const m = (nm, type, off, bit, ro) => ({ name: nm, type, off, bit: bit || 0, def: '', comment: '', typeText: TYPE_NAME[type], readOnly: !!ro });
    let members, size, inst;
    if (N in SYS_TIMER_TYPES) { members = [m('PT', T.TIME, 16), m('ET', T.TIME, 0, 0, true), m('IN', T.BOOL, 12, 0, true), m('Q', T.BOOL, 12, 1, true)]; size = 20; inst = { kind: 'timer', only: SYS_TIMER_TYPES[N] }; }
    else if (N in SYS_COUNTER_TYPES) {
      const ct = TYPE_BY_NAME[SYS_COUNTER_TYPES[N]];
      members = [m('CU', T.BOOL, 4, 0, true), m('CD', T.BOOL, 4, 1, true), m('QU', T.BOOL, 4, 2, true), m('QD', T.BOOL, 4, 3, true), m('CV', ct, 4 - TYPE_SIZE[ct], 0, true)];
      size = 8; inst = { kind: 'counter', dt: SYS_COUNTER_TYPES[N] };
    } else if (N === 'R_TRIG' || N === 'F_TRIG') { members = [m('CLK', T.BOOL, 0, 0, true), m('Q', T.BOOL, 0, 1, true)]; size = 4; inst = { kind: 'trig', only: N }; }
    else return null;
    return { key: N, name: N, size, members, inst };
  }
  // az utasításhoz (TON, CTU Int, R_TRIG…) illő rendszer-példánytípus neve; a timer-coil (-(TON)-) is
  function sysInstTypeFor(k, dt) {
    if (TIMER_KINDS.indexOf(k) >= 0) return 'IEC_TIMER';
    if (k === 'CTU' || k === 'CTD' || k === 'CTUD') { const e = Object.entries(SYS_COUNTER_TYPES).find(([, t]) => t === (dt || 'Int')); return e ? e[0] : 'IEC_COUNTER'; }
    if (k === 'R_TRIG' || k === 'F_TRIG') return k;
    return null;
  }
  const sysInstKind = (k) => (TIMER_KINDS.indexOf(k) >= 0 ? 'timer' : k === 'CTU' || k === 'CTD' || k === 'CTUD' ? 'counter' : k === 'R_TRIG' || k === 'F_TRIG' ? 'trig' : null);
  // illik-e a példány (st.inst) az utasításhoz
  function sysInstFits(stInst, k, dt) {
    if (!stInst) return false;
    const kind = sysInstKind(k);
    if (stInst.kind !== kind) return false;
    if (kind === 'timer') return !stInst.only || stInst.only === k;
    if (kind === 'counter') return stInst.dt === (dt || 'Int');
    if (kind === 'trig') return stInst.only === k;
    return false;
  }
  const isStructTypeText = (t) => /^\s*(struct|dtl)\s*$/i.test(String(t || '')) || UDT_RE.test(String(t || '')) || SYS_INST_RE.test(String(t || ''));
  // FB-típus (multipéldány): a tagok az FB Input/Output/InOut/Static változói a példány-DB elrendezésében
  function fbInstSt(fb, depth) {
    const key = '"' + fb.name + '"';
    if (stCache.has(key)) return stCache.get(key);
    stCache.set(key, null);   // körkörös multipéldány ellen
    const lay = layoutIface(fb, []);
    const members = [];
    for (const v of lay.locals.values()) if (v.area === AREA.DI && !v.member) members.push({ name: v.name, type: v.type, off: v.offset, bit: v.bit, arr: v.arr, st: v.st, sd: v.sd, def: v.def, comment: '', typeText: '', section: v.section });
    const size = Math.max(lay.instSize, fbInstSizes.get(fb.name.toLowerCase()) || 0);
    const st = { key, name: key, size: (size + 1) & ~1, members, inst: { kind: 'fb', fb: fb.name } };
    stCache.set(key, st);
    return st;
  }
  function structOf(typeText, members, depth) {
    const t = String(typeText || '').trim();
    if ((depth || 0) > 8) return null;
    let mem, key, name;
    if (SYS_INST_RE.test(t)) return sysInstSt(t);
    if (/^dtl$/i.test(t)) { mem = DTL_MEMBERS; key = 'DTL'; name = 'DTL'; }
    else if (/^struct$/i.test(t)) { if (!Array.isArray(members)) return null; mem = members; key = null; name = 'Struct'; }
    else {
      const m = UDT_RE.exec(t);
      if (!m) return null;
      const u = curTypes.get(m[1].trim().toLowerCase());
      if (!u) { const fb = curFbs.get(m[1].trim().toLowerCase()); return fb ? fbInstSt(fb, depth) : null; }
      mem = u.members || []; key = '"' + u.name + '"'; name = '"' + u.name + '"';
      if (stCache.has(key)) return stCache.get(key);
      stCache.set(key, null);   // körkörös hivatkozás ellen
    }
    const list = mem.filter((v) => v && String(v.name || '').trim());
    const lay = layoutVars(list, 0, (depth || 0) + 1);
    if (lay.entries.some((e) => !e)) { if (key && key !== 'DTL') stCache.delete(key); return null; }
    const ms = list.map((v, i) => Object.assign({ name: String(v.name).trim(), def: v.start !== undefined && v.start !== '' ? v.start : v.default, comment: v.comment || '', typeText: String(v.type || ''), raw: v }, lay.entries[i]));
    const st = { key: key || ('{' + ms.map((x) => x.name + ':' + (x.st ? x.st.key : TYPE_NAME[x.type]) + (x.arr ? `[${x.arr.lo}..${x.arr.hi}]` : '')).join(',') + '}'), name, size: lay.size, members: ms };
    if (key && key !== 'DTL') stCache.set(key, st);
    return st;
  }
  // Változó típusa: elemi típus, struktúra vagy egydimenziós tömb – "Array[0..9] of Int" (Studio 0.5.9), "Array[1..3] of "Motor""
  // → { type, arr?: { lo, hi, n }, st? } vagy null
  const ARRAY_RE = /^\s*Array\s*\[\s*(-?\d+)\s*\.\.\s*(-?\d+)\s*\]\s*of\s+(String\s*\[\s*\d+\s*\]|[A-Za-z_]+|"[^"]+")\s*$/i;
  const ARRAY_MAX = 4096;
  // String[n]: 2 bájt fejléc (legnagyobb hossz, tényleges hossz) + n karakter; a „String” = String[254]
  const STRING_RE = /^\s*String\s*(?:\[\s*(\d+)\s*\])?\s*$/i;
  function stringDesc(s) {
    const m = STRING_RE.exec(String(s == null ? '' : s));
    if (!m) return null;
    const n = m[1] === undefined ? 254 : parseInt(m[1], 10);
    if (!(n >= 1 && n <= 254)) return null;
    return { size: (n + 3) & ~1, str: n };
  }
  function parseVarType(s, members, depth) {
    { const sd = stringDesc(s); if (sd) return { type: T.STRING, sd }; }
    const t = TYPE_BY_NAME[s];
    if (t) return { type: t };
    if (isStructTypeText(s)) { const st = structOf(s, members, depth); return st ? { type: T.STRUCT, st } : null; }
    const m = ARRAY_RE.exec(String(s == null ? '' : s));
    if (!m) return null;
    const lo = parseInt(m[1], 10), hi = parseInt(m[2], 10);
    if (hi < lo || lo < -32768 || hi > 32767 || hi - lo + 1 > ARRAY_MAX) return null;
    if (isStructTypeText(m[3])) {
      const st = structOf(m[3], members, depth);
      return st ? { type: T.STRUCT, st, arr: { lo, hi, n: hi - lo + 1 } } : null;
    }
    { const sd = stringDesc(m[3]); if (sd) return { type: T.STRING, sd, arr: { lo, hi, n: hi - lo + 1 } }; }
    const en = ELEM_TYPES.find((x) => x.toLowerCase() === m[3].toLowerCase());
    if (!en) return null;
    return { type: TYPE_BY_NAME[en], arr: { lo, hi, n: hi - lo + 1 } };
  }
  const arrayTypeText = (lo, hi, elem) => `Array[${lo}..${hi}] of ${elem}`;
  // tömb kezdő-/alapértékei: elemenként pontosvesszővel (nem Real elemnél vesszővel is) – a szerkesztő elemenként írja
  const splitArrayValues = (txt, type) => (String(txt == null ? '' : txt).trim() ? String(txt).trim().split(type === T.REAL || type === T.LREAL || type === T.CHAR || type === T.STRING ? /\s*;\s*/ : /\s*[;,]\s*/) : []);
  function setArrayValue(txt, type, k, val) {
    const parts = splitArrayValues(txt, type);
    while (parts.length <= k) parts.push('');
    parts[k] = String(val == null ? '' : val).trim();
    while (parts.length && !parts[parts.length - 1]) parts.pop();
    return parts.join('; ');
  }
  const arrayStrideBits = (type, st) => (st ? st.size * 8 : type === T.BOOL ? 1 : TYPE_SIZE[type] * 8);
  // Tömbelem címe: a tömb kezdőcíméhez képest (bájt, bit)
  function arrayElemAddr(off, bit, type, arr, i, st) {
    const bp = off * 8 + (bit || 0) + (i - arr.lo) * arrayStrideBits(type, st);
    return { off: bp >> 3, bit: bp & 7 };
  }
  // Struktúra tagjai lapítva ("Név.Tag.Altag"): a tömbként deklarált struktúra elemei nem (azokat a tömbindex oldja fel).
  // starts: a változó saját kezdőértékei tagonként ({ 'Tag.Altag': '5' }), különben a típus alapértéke
  function flatStruct(prefix, path, rel, bit0, st, starts, push) {
    for (const m of st.members) {
      const p2 = path ? path + '.' + m.name : m.name;
      const ov = starts && Object.prototype.hasOwnProperty.call(starts, p2) && String(starts[p2]).trim() !== '' ? starts[p2] : undefined;
      const en = { name: prefix + '.' + m.name, type: m.type, rel: rel + m.off, bit: m.bit, def: ov !== undefined ? ov : m.def, member: true };
      if (m.arr) en.arr = m.arr;
      if (m.st) en.st = m.st;
      if (m.sd) en.sd = m.sd;
      push(en);
      if (m.st && !m.arr) flatStruct(prefix + '.' + m.name, p2, rel + m.off, 0, m.st, starts, push);
    }
  }
  // String kezdőértéke: fejléc (legnagyobb hossz, tényleges hossz) + karakterek; üres szövegnél is a fejléc
  function initString(buf, abs, max, txt) {
    if (abs + 2 > buf.length) return null;
    buf[abs] = max; buf[abs + 1] = 0;
    if (!txt) return null;
    const t2 = txt.trim();
    // idézőjel nélkül is elfogadjuk (a szerkesztő kezdőértékként így is beírhatja), ilyenkor a karakterek úgy, ahogy vannak
    const o = /^(STRING#)?'/i.test(t2) ? (parseTypedLiteral(t2) || {}) : { type: T.STRING, bytes: Array.from(t2).map((ch) => ch.charCodeAt(0)) };
    const bytes = o.type === T.STRING && o.bytes.every((c) => c <= 255) ? o.bytes : o.type === T.CHAR ? [o.value] : null;
    if (!bytes) return `érvénytelen szöveges kezdőérték (${txt}) – idézőjelben add meg, pl. 'Hello'`;
    if (bytes.length > max) return `a kezdőérték hosszabb (${bytes.length}), mint a String[${max}]`;
    buf[abs + 1] = bytes.length;
    bytes.forEach((c, i) => { if (abs + 2 + i < buf.length) buf[abs + 2 + i] = c; });
    return null;
  }
  // Struktúratömb elemeinek alapértékei (a típusból) a kezdőérték-képbe
  function initStructInto(buf, abs, st, errs) {
    for (const m of st.members) {
      const a = abs + m.off;
      const n = m.arr ? m.arr.n : 1;
      for (let k = 0; k < n; k++) {
        if (m.st) { initStructInto(buf, a + k * m.st.size, m.st, errs); continue; }
        if (m.sd) { const txt = m.arr ? (splitArrayValues(m.def, T.STRING)[k] || '') : String(m.def == null ? '' : m.def).trim(); const e2 = initString(buf, a + k * m.sd.size, m.sd.str, txt); if (e2) errs.push(`${st.name}.${m.name}: ${e2}`); continue; }
        const txt = m.arr ? (splitArrayValues(m.def, m.type)[k] || '') : String(m.def == null ? '' : m.def).trim();
        if (!txt) continue;
        const val = parseValueFor(txt, m.type);
        if (val === null) { errs.push(`${st.name}.${m.name}: érvénytelen alapérték (${txt})`); continue; }
        const ea = m.arr ? arrayElemAddr(a, m.bit, m.type, m.arr, m.arr.lo + k) : { off: a, bit: m.bit };
        if (ea.off >= buf.length) continue;
        if (m.type === T.BOOL) { if (val) buf[ea.off] |= 1 << ea.bit; }
        else encodeValue(m.type, val).forEach((bt, q) => { if (ea.off + q < buf.length) buf[ea.off + q] = bt; });
      }
    }
  }
  // Változólista elrendezése (S7 "standard" elrendezés: Bool bitenként, a többi páros címre; a tömb páros címen kezdődik)
  function layoutVars(list, start, depth) {
    let byte = start || 0, bit = 0, inBits = false;
    const out = [];
    for (const v of list) {
      const pt = parseVarType(v.type, v.members, depth);
      if (!pt) { out.push(null); continue; }
      const t = pt.type;
      if (pt.arr || pt.st || pt.sd) {
        if (inBits) { byte++; bit = 0; inBits = false; }
        if (byte & 1) byte++;
        const en = { off: byte, bit: 0, type: t };
        if (pt.arr) en.arr = pt.arr;
        if (pt.st) en.st = pt.st;
        if (pt.sd) en.sd = pt.sd;
        out.push(en);
        const el = pt.st || pt.sd;
        byte += el ? el.size * (pt.arr ? pt.arr.n : 1) : t === T.BOOL ? Math.ceil(pt.arr.n / 8) : pt.arr.n * TYPE_SIZE[t];
        if (byte & 1) byte++;
        continue;
      }
      if (t === T.BOOL) {
        if (!inBits) { inBits = true; bit = 0; }
        out.push({ off: byte, bit, type: t });
        if (++bit === 8) { byte++; bit = 0; inBits = false; }
      } else {
        if (inBits) { byte++; bit = 0; inBits = false; }
        const sz = TYPE_SIZE[t];
        if (sz >= 2 && (byte & 1)) byte++;
        out.push({ off: byte, bit: 0, type: t });
        byte += sz;
      }
    }
    if (inBits) byte++;
    if (byte & 1) byte++;
    return { entries: out, size: byte };
  }
  // Szervezőblokk-fajták (Studio 0.15.0, fw 0.13.0 – TIA V20: Program cycle, Startup, Time delay / Cyclic / Hardware / Time error interrupt).
  // A fajtát az OB száma adja (mint az iparban); code = a programkép IRQ1 függelékének fajtakódja, prio = alapprioritás.
  const OB_KINDS = {
    cycle: { name: 'Főciklus', lo: 1, hi: 1 },
    startup: { name: 'Indítás', lo: 100, hi: 100 },
    delay: { name: 'Késleltetett megszakítás', lo: 20, hi: 23, prio: 3, code: 2 },
    cyclic: { name: 'Ciklikus megszakítás', lo: 30, hi: 38, prio: 8, code: 1 },
    hw: { name: 'Hardveres megszakítás', lo: 40, hi: 47, prio: 18, code: 3 },
    timeerr: { name: 'Időhiba-megszakítás', lo: 80, hi: 80, prio: 22, code: 4 },
  };
  function obKindOf(b) {
    if (!b || b.type !== 'OB') return null;
    const n = b.number | 0;
    for (const k of Object.keys(OB_KINDS)) if (n >= OB_KINDS[k].lo && n <= OB_KINDS[k].hi) return k;
    return null;
  }
  // a megszakítás-OB-k indítási adatai (Input): a VM a keret elejére írja őket, az elrendezés rögzített
  const OB_START_INFO = {
    cyclic: [['Initial_Call', 'Bool', 'Első hívás RUN-ba lépés (vagy SET_CINT) után'], ['Event_Count', 'Int', 'Az előző hívás óta elmaradt indítások száma']],
    delay: [['Sign', 'Word', 'Az SRT_DINT SIGN bemenetének értéke']],
    hw: [['LADDR', 'Word', 'A kiváltó modul hardver-azonosítója'], ['USI', 'Word', 'Felhasználói azonosító (16#FFFF)'], ['IChannel', 'USInt', 'A kiváltó bemeneti csatorna száma'], ['EventType', 'Byte', 'Esemény: 16#00 felfutó, 16#01 lefutó él']],
    timeerr: [['fault_id', 'Byte', 'Hibakód: 16#01 ciklusidő-túllépés, 16#05 elmaradt megszakítás'], ['csg_OBnr', 'UInt', 'Az érintett OB száma'], ['csg_prio', 'UInt', 'Az érintett OB prioritása']],
  };
  const obStartInfo = (b) => (OB_START_INFO[obKindOf(b)] || []).map(([name, type, comment]) => ({ name, type, comment, start: '', fixed: true }));
  function obPrioOf(b) { const k = obKindOf(b), d = OB_KINDS[k]; if (!d || !d.prio) return 1; if (k === 'timeerr') return 22; const p = b.prio | 0; return p >= 2 && p <= 24 ? p : d.prio; }
  function obCycleOf(b) { const c = b.cyclic || {}; return { cycleMs: Number.isFinite(+c.cycleMs) && +c.cycleMs > 0 ? Math.round(+c.cycleMs) : 100, phaseMs: Math.max(0, Math.round(+c.phaseMs || 0)) }; }
  // hardveres megszakítások eseményei (TIA: DI csatorna → felfutó / lefutó él észlelése): pin.hwRise / pin.hwFall = OB-szám
  function hwEventsOf(dev) {
    const out = [];
    let k = 0;
    for (const pin of (dev && dev.pins) || []) {
      if (pin.kind !== 'DI' || isMcp(pin)) continue;   // az I/O-bővítő csatornájának nincs saját megszakítása
      for (const [edge, key, nm] of [[0, 'hwRise', 'Felfutó él'], [1, 'hwFall', 'Lefutó él']]) {
        if (pin[key] === undefined || pin[key] === null || pin[key] === '') continue;
        const a = parseAddress(pin.addr);
        out.push({ ev: out.length + 1, name: `${nm} ${k}`, addr: pin.addr, byte: a ? a.offset : 0, bit: a ? a.bit : 0, edge, gpio: +pin.gpio, inv: pin.invert ? 1 : 0, ob: pin[key] === 0 ? 0 : +pin[key] || 0, filter: pin.filter });
      }
      k++;
    }
    return out;
  }
  const IFACE_SECTIONS = {
    OB: ['Input', 'Temp'],
    FC: ['Input', 'Output', 'InOut', 'Temp'],
    FB: ['Input', 'Output', 'InOut', 'Static', 'Temp'],
  };
  const SECTION_NAME = { Input: 'Input', Output: 'Output', InOut: 'InOut', Static: 'Static', Temp: 'Temp', Return: 'Return' };
  // Blokk-interfész elrendezése: lokális változók, paraméterek, kerethossz, példányméret
  function layoutIface(b, errors) {
    const iface = b.iface || {};
    const locals = new Map();
    const params = [];
    const sec = (n) => (iface[n] || []).filter((v) => v && String(v.name || '').trim());
    const seen = new Set();
    const check = (v, section) => {
      const nm = String(v.name).trim();
      if (!/^[A-Za-z_áéíóöőúüűÁÉÍÓÖŐÚÜŰ][\wáéíóöőúüűÁÉÍÓÖŐÚÜŰ]*$/.test(nm)) errors.push({ block: b.name, blockId: b.id, where: 'iface', msg: `${b.name}: érvénytelen változónév az interfészben: "${nm}".` });
      if (seen.has(nm.toLowerCase())) errors.push({ block: b.name, blockId: b.id, where: 'iface', msg: `${b.name}: a(z) "${nm}" név többször szerepel az interfészben.` });
      seen.add(nm.toLowerCase());
      const pt = parseVarType(v.type, v.members);
      if (!pt) errors.push({ block: b.name, blockId: b.id, where: 'iface', msg: `${b.name}: #${nm} – ismeretlen adattípus (${v.type}).` });
      else if (pt.st && pt.st.inst && (section !== 'Static' || b.type !== 'FB')) errors.push({ block: b.name, blockId: b.id, where: 'iface', msg: `${b.name}: #${nm} – ${pt.st.inst.kind === 'fb' ? 'FB-típusú' : pt.st.name + ' típusú'} változó (multipéldány) csak FB Static részében lehet.` });
      else if (pt.st && pt.st.inst && pt.arr) errors.push({ block: b.name, blockId: b.id, where: 'iface', msg: `${b.name}: #${nm} – példányokból álló tömb még nem használható.` });
      else if (pt.sd && section !== 'Static') errors.push({ block: b.name, blockId: b.id, where: 'iface', msg: `${b.name}: #${nm} – String egyelőre csak Static változó (vagy DB-változó) lehet.` });
      else if (pt.st && section !== 'Static' && section !== 'Temp') errors.push({ block: b.name, blockId: b.id, where: 'iface', msg: `${b.name}: #${nm} – struktúra / PLC-adattípus egyelőre csak Static vagy Temp változó lehet (paraméterként még nem adható át).` });
      else if (pt.arr && section !== 'Static' && section !== 'Temp') errors.push({ block: b.name, blockId: b.id, where: 'iface', msg: `${b.name}: #${nm} – tömb csak Static vagy Temp változó lehet (paraméterként még nem adható át).` });
    };
    const add = (list, layout, area, section) => {
      list.forEach((v, i) => {
        const e = layout.entries[i];
        if (!e) return;
        const ent = { name: String(v.name).trim(), type: e.type, area, offset: e.off, bit: e.bit, section, def: v.default };
        if (e.arr) ent.arr = e.arr;
        if (e.st) ent.st = e.st;
        if (e.sd) ent.sd = e.sd;
        locals.set(ent.name.toLowerCase(), ent);
        if (e.st && !e.arr) flatStruct(ent.name, '', e.off, 0, e.st, v.starts, (m) => locals.set(m.name.toLowerCase(), { name: m.name, type: m.type, area, offset: m.rel, bit: m.bit, section, def: m.def, arr: m.arr, st: m.st, sd: m.sd, member: true }));
        if (section === 'Input') params.push(Object.assign({ dir: 1 }, ent));
        else if (section === 'Output' || section === 'Return') params.push(Object.assign({ dir: 2 }, ent));
        else if (section === 'InOut') params.push(Object.assign({ dir: 3 }, ent));
      });
    };
    let frame = 0, instSize = 0;
    if (b.type === 'FB') {
      const secs = ['Input', 'Output', 'InOut', 'Static'];
      const lists = secs.map(sec);
      lists.forEach((l, i) => l.forEach((v) => check(v, secs[i])));
      const all = [].concat(...lists);
      const lay = layoutVars(all, 0);
      let k = 0;
      lists.forEach((l, i) => { add(l, { entries: lay.entries.slice(k, k + l.length) }, AREA.DI, secs[i]); k += l.length; });
      instSize = lay.size;
      const tl = sec('Temp'); tl.forEach((v) => check(v, 'Temp'));
      const tlay = layoutVars(tl, 0);
      add(tl, tlay, AREA.L, 'Temp');
      frame = tlay.size;
    } else {
      const secs = b.type === 'FC' ? ['Input', 'Output', 'InOut', 'Temp'] : ['Input', 'Temp'];
      const lists = secs.map((n) => (b.type === 'OB' && n === 'Input' ? obStartInfo(b) : sec(n)));
      lists.forEach((l, i) => l.forEach((v) => check(v, secs[i])));
      const rt = b.type === 'FC' && iface.Return && iface.Return !== 'Void' ? [{ name: 'Ret_Val', type: iface.Return }] : [];
      if (rt.length && !TYPE_BY_NAME[rt[0].type]) errors.push({ block: b.name, blockId: b.id, where: 'iface', msg: `${b.name}: érvénytelen visszatérési típus (${iface.Return}).` });
      const all = [].concat(...lists, rt);
      const lay = layoutVars(all, 0);
      let k = 0;
      lists.forEach((l, i) => { add(l, { entries: lay.entries.slice(k, k + l.length) }, AREA.L, secs[i]); k += l.length; });
      if (rt.length) add(rt, { entries: lay.entries.slice(k) }, AREA.L, 'Return');
      frame = lay.size;
    }
    return { locals, params, frame, instSize };
  }

  // Kompatibilis-e az operandus típusa a lábbal
  function typeCompatible(want, got, isConst) {
    if (want === got) return true;
    if (want === T.STRING || got === T.STRING) return isConst && want === T.STRING && got === T.CHAR;   // 'A' karakterállandó String helyén
    if (want === T.STRUCT || got === T.STRUCT) return false;
    if (isConst) {
      const intConst = got === T.INT || got === T.DINT || got === T.UDINT;
      if (isInteger(want) && intConst) return true;
      if (want === T.TIME && (got === T.INT || got === T.DINT)) return true;
      if (isRealT(want) && intConst) return true;
      if (want === T.LREAL && got === T.REAL) return true;
      if (want === T.DWORD && got === T.UDINT) return true;
      if (isBitString(want) && (got === T.WORD || got === T.DWORD || got === T.INT || got === T.DINT)) return true;
      if (want === T.INT && got === T.WORD) return true;
      if (want === T.DINT && (got === T.WORD || got === T.DWORD)) return true;
      return false;
    }
    // Azonos szélesség elfogadható (pl. %MW10 Int-ként), de Real és egész nem keverhető
    if (isRealT(want) !== isRealT(got)) return false;
    if (TYPE_SIZE[want] === TYPE_SIZE[got] && TYPE_SIZE[want] > 0) return true;
    return false;
  }

  function constFits(type, value) {
    if (isRealT(type) || type === T.BOOL) return true;
    const r = TYPE_RANGE[type];
    if (!r) return false;
    return value >= r[0] && value <= r[1];
  }

  // ------------------------------------------------------------------
  // Hálózat-fa segédfüggvények (szerkesztés LAD és FBD nézetben is)
  // ------------------------------------------------------------------
  let idCounter = 1;
  function newId() { return 'e' + Date.now().toString(36) + (idCounter++).toString(36); }
  function ensureIds(node) {
    if (!node.id) node.id = newId();
    if (node.t === 'S') node.items.forEach(ensureIds);
    if (node.t === 'P') node.branches.forEach(ensureIds);
    if (node.t === 'B' && node.pinNets) Object.values(node.pinNets).forEach(ensureIds);
    return node;
  }
  // Doboz Bool bemenete elé kötött logika (pl. SR R1-e, CTU R-je): el.pinNets[láb] = { t:'S', items }
  function pinSeriesList(el) { return el && el.t === 'B' && el.pinNets ? Object.keys(el.pinNets).map((k) => [k, el.pinNets[k]]).filter(([, s]) => s && s.t === 'S') : []; }
  // A beépített dobozok és blokkhívások mely bemenetei kaphatnak logikát (Bool, nem az áramút-bemenet)
  function logicPins(el, callDef) {
    if (!el || el.t !== 'B') return [];
    const b = el.k === 'CALL' ? (callDef ? callDef(el) : null) : boxDefOf(el);
    if (!b || b.cmp) return [];
    return b.in.filter((p) => p.t === 'Bool').map((p) => p.n);
  }
  function isOutput(el) { return el.t === 'O' || (el.t === 'B' && !isInlineBox(el)); }
  // Összehasonlítók és tartományvizsgálók "érintkezőként" viselkednek
  function isInlineBox(el) { return el.t === 'B' && el.k !== 'CALL' && !!BOX[el.k] && (BOX[el.k].cmp || el.k === 'IN_RANGE' || el.k === 'OUT_RANGE'); }
  function isLogicLeaf(el) { return el.t === 'C' || isInlineBox(el); }

  // Megkeresi az elem szülő-sorát és indexét
  function findParent(series, id, parentPar) {
    for (let i = 0; i < series.items.length; i++) {
      const it = series.items[i];
      if (it.id === id) return { series, index: i, parallel: parentPar || null };
      for (const [pn, ps] of pinSeriesList(it)) {
        if (ps.id === id) return { series: null, pinOf: it, pin: pn, pinSeries: ps, parentSeries: series, parIndex: i };
        const r = findParent(ps, id, null);
        if (r) return r;
      }
      if (it.t === 'P') {
        for (const br of it.branches) {
          if (br.id === id) return { series: null, branchOf: it, branch: br, parentSeries: series, parIndex: i };
          const r = findParent(br, id, it);
          if (r) return r;
        }
      }
    }
    return null;
  }
  function findNode(series, id) {
    for (const it of series.items) {
      if (it.id === id) return it;
      for (const [, ps] of pinSeriesList(it)) {
        if (ps.id === id) return ps;
        const r = findNode(ps, id);
        if (r) return r;
      }
      if (it.t === 'P') for (const br of it.branches) {
        if (br.id === id) return br;
        const r = findNode(br, id);
        if (r) return r;
      }
    }
    return null;
  }
  function walk(node, fn) {
    if (node.t === 'S') node.items.forEach((x) => walk(x, fn));
    else if (node.t === 'P') node.branches.forEach((x) => walk(x, fn));
    else { fn(node); for (const [, ps] of pinSeriesList(node)) walk(ps, fn); }
  }
  // Bemenet-forráspontok követése: a pont az „after” elem mögött van (beszúrás/törlés után is ugyanott marad)
  function syncTaps(root) {
    walk(root, (el) => {
      for (const [, ps] of pinSeriesList(el)) if (ps.tap && ps.tap.after !== undefined) {
        const ser = ps.tap.s === root.id ? root : findNode(root, ps.tap.s);
        if (!ser || ser.t !== 'S') continue;
        if (ps.tap.after === null) ps.tap.i = 0;
        else { const ix = ser.items.findIndex((x) => x.id === ps.tap.after); if (ix >= 0) ps.tap.i = ix + 1; }
      }
    });
  }
  // Rendrakás: üres ágak törlése, egyágú párhuzamos kiterítése, és a csak egy párhuzamos blokkból álló ág
  // beolvasztása a külsőbe (villamosan ugyanaz a két csomópont → egy közös függőleges, mint az iparban).
  // pts: { s, i } pontok, amelyeket az átrendezés közben követni kell (a doboz-bemenetek forráspontjait magától követi).
  function normalize(series, pts) {
    syncTaps(series);
    const taps = [];
    walk(series, (el) => { for (const [, ps] of pinSeriesList(el)) if (ps.tap) taps.push(ps.tap); });
    tidySeries(series, (pts || []).concat(taps));
    for (const t of taps) if (t.after !== undefined) {
      const ser = t.s === series.id ? series : findNode(series, t.s);
      if (ser && ser.t === 'S') t.after = t.i > 0 && ser.items[t.i - 1] ? ser.items[t.i - 1].id : null;
    }
    return series;
  }
  function tidySeries(ser, pts) {
    for (let k = 0; k < ser.items.length; k++) {
      const it = ser.items[k];
      if (it.t === 'B' && it.pinNets) {
        for (const [pn, ps] of pinSeriesList(it)) { tidySeries(ps, pts); if (!ps.items.length) delete it.pinNets[pn]; }
        if (!Object.keys(it.pinNets).length) delete it.pinNets;
      }
      if (it.t !== 'P') continue;
      it.branches.forEach((b) => tidySeries(b, pts));
      const out = [];
      for (const b of it.branches) {
        if (!b.open && b.items.length === 1 && b.items[0].t === 'P') {
          for (const q of pts) if (q.s === b.id) { q.s = ser.id; q.i = k + (q.i ? 1 : 0); }
          out.push(...b.items[0].branches);
        } else if (b.items.length || b.open) out.push(b);
        else for (const q of pts) if (q.s === b.id) { q.s = ser.id; q.i = k; }
      }
      // a fő áramút mindig zárt ág (ha csak nyitott maradt, az első lesz az)
      if (out.length && out[0].open) { const c = out.findIndex((b) => !b.open); if (c > 0) out.unshift(out.splice(c, 1)[0]); else delete out[0].open; }
      it.branches = out;
      if (out.length > 1) continue;
      const top = out[0], n = top ? top.items.length : 0;
      for (const q of pts) {
        if (q.s === ser.id) { if (q.i > k) q.i += n - 1; }
        else if (top && q.s === top.id) { q.s = ser.id; q.i += k; }
      }
      ser.items.splice(k, 1, ...(top ? top.items : []));
      k += n - 1;
    }
  }
  // A hálózat villamos csomópontjai: két pont ({ s, i }) azonos, ha vezeték köti össze őket (egy párhuzamos blokk
  // eleje = az ágai eleje, a vége = a zárt ágai vége; a bemenet-logika eleje = a forráspontja).
  function netNodes(root) {
    const up = new Map(), list = [];
    const key = (s, i) => s + '|' + i;
    const find = (k) => { while (up.has(k)) k = up.get(k); return k; };
    const join = (a, b) => { a = find(a); b = find(b); if (a !== b) up.set(a, b); };
    (function visit(ser) {
      list.push(ser);
      ser.items.forEach((it, k) => {
        if (it.t === 'P') for (const b of it.branches) {
          join(key(b.id, 0), key(ser.id, k));
          if (!b.open) join(key(b.id, b.items.length), key(ser.id, k + 1));
          visit(b);
        }
        for (const [, ps] of pinSeriesList(it)) { join(key(ps.id, 0), ps.tap ? key(ps.tap.s, ps.tap.i) : key(root.id, 0)); visit(ps); }
      });
    })(root);
    return { series: list, at: (pt) => find(key(pt.s, pt.i)) };
  }
  // Ág bekötése két tetszőleges pont közé (az áram A-tól B felé folyik). null: nem köthető (rövidzár, visszafelé folyna
  // az áram, vagy olyan kereszteződés lenne, amely nem soros-párhuzamos).
  function linkPoints(root, A, B, items, prefer) {
    const nn = netNodes(root), a = nn.at(A), b = nn.at(B);
    if (a === b || !items.length) return null;
    const list = nn.series.filter((x) => x.id === prefer).concat(nn.series.filter((x) => x.id !== prefer));
    for (const ser of list) {
      let i = -1, j = -1;
      for (let q = 0; q <= ser.items.length; q++) { const c = nn.at({ s: ser.id, i: q }); if (c === a) i = q; if (c === b && j < 0) j = q; }
      if (i >= 0 && j > i) return branchBetween(root, ser.id, i, j, () => items);
    }
    return null;
  }
  function insertAfter(root, refId, el) {
    ensureIds(el);
    if (!refId) { root.items.push(el); return el; }
    const p = findParent(root, refId);
    if (!p) { root.items.push(el); return el; }
    if (p.series) p.series.items.splice(p.index + 1, 0, el);
    else p.branch.items.push(el);
    return el;
  }
  function insertAt(series, index, el) {
    ensureIds(el);
    series.items.splice(Math.max(0, Math.min(index, series.items.length)), 0, el);
    return el;
  }
  function removeNode(root, id) {
    const p = findParent(root, id);
    if (!p) return false;
    if (p.series) p.series.items.splice(p.index, 1);
    else if (p.pinOf) delete p.pinOf.pinNets[p.pin];
    else p.branchOf.branches = p.branchOf.branches.filter((b) => b !== p.branch);
    normalize(root);
    return true;
  }
  // Kijelölt (egymást követő) elemek köré párhuzamos ág nyitása
  function wrapParallel(root, ids, newEl) {
    if (!ids.length) return null;
    const first = findParent(root, ids[0]);
    if (!first || !first.series) return null;
    const ser = first.series;
    const idx = ids.map((id) => ser.items.findIndex((x) => x.id === id)).filter((i) => i >= 0).sort((a, b) => a - b);
    if (!idx.length) return null;
    const lo = idx[0], hi = idx[idx.length - 1];
    const moved = ser.items.slice(lo, hi + 1);
    // Ha pontosan egy párhuzamos elem van kijelölve, új ágat adunk hozzá
    if (moved.length === 1 && moved[0].t === 'P') {
      const br = ensureIds({ t: 'S', items: [newEl] });
      moved[0].branches.push(br);
      return newEl;
    }
    const par = ensureIds({ t: 'P', branches: [ensureIds({ t: 'S', items: moved }), ensureIds({ t: 'S', items: [newEl] })] });
    ensureIds(newEl);
    ser.items.splice(lo, hi - lo + 1, par);
    return newEl;
  }

  // Párhuzamos ág húzása egy sor két pontja között (TIA: ág nyitása / zárása).
  // A két pont közötti elemek kerülnek a felső ágba, alul új ág nyílik (érintkezővel, vagy ha a
  // szakasz kimenettel végződik, tekerccsel = párhuzamos kimenet). Visszaad: { par, el } vagy null.
  function branchBetween(root, seriesId, i, j, mkEl) {
    const ser = seriesId === root.id ? root : findNode(root, seriesId);
    if (!ser || ser.t !== 'S') return null;
    const lo = Math.max(0, Math.min(i, j)), hi = Math.min(ser.items.length, Math.max(i, j));
    if (hi <= lo) return null;
    const moved = ser.items.slice(lo, hi);
    const endsWithOutput = hi === ser.items.length && moved.some((x) => x.t !== 'P' && isOutput(x));
    const made = mkEl(endsWithOutput);
    const newItems = Array.isArray(made) ? made : [made];
    newItems.forEach(ensureIds);
    const br = ensureIds({ t: 'S', items: newItems });
    if (moved.length === 1 && moved[0].t === 'P') { moved[0].branches.push(br); return { par: moved[0], el: newItems[0], br }; }
    const par = ensureIds({ t: 'P', branches: [ensureIds({ t: 'S', items: moved }), br] });
    ser.items.splice(lo, hi - lo, par);
    return { par, el: newItems[0], br };
  }
  // Nyitott leágazás (TIA „ág nyitása”): a sor egy pontjából induló ág, amelynek a vége szabad.
  // Rá bármit lehet tenni; a végén tekercs/doboz = párhuzamos kimenet, különben a vége behúzandó.
  function openBranchAt(root, seriesId, index) {
    let ser = seriesId === root.id ? root : findNode(root, seriesId);
    if (!ser || ser.t !== 'S' || index < 0) return null;
    if (index >= ser.items.length) {
      // egy ág vége: ugyanaz a csomópont, mint a párhuzamos blokk utáni pont
      const nn = netNodes(root), c = nn.at({ s: ser.id, i: ser.items.length });
      let hit = null;
      for (const x of nn.series) for (let q = 0; q < x.items.length && !hit; q++) if (nn.at({ s: x.id, i: q }) === c) hit = [x, q];
      if (!hit) return null;
      [ser, index] = hit;
    }
    const rest = ser.items.slice(index);
    const br = ensureIds({ t: 'S', open: true, items: [] });
    if (rest.length === 1 && rest[0].t === 'P') { rest[0].branches.push(br); return { par: rest[0], br }; }
    const par = ensureIds({ t: 'P', branches: [ensureIds({ t: 'S', items: rest }), br] });
    ser.items.splice(index, rest.length, par);
    return { par, br };
  }
  // Útvonal a gyökértől egy elemig: [[sor id, index], …] – csak a fő áramút (sorok és párhuzamos ágak) mentén
  function pathTo(series, id, acc) {
    acc = acc || [];
    for (let i = 0; i < series.items.length; i++) {
      const it = series.items[i];
      const here = acc.concat([[series.id, i]]);
      if (it.id === id) return here;
      if (it.t === 'P') for (const br of it.branches) { const r = pathTo(br, id, here); if (r) return r; }
    }
    return null;
  }
  // Forráspont létrehozása: sor + index, és a pont előtti elem azonosítója (követéshez)
  function makeTap(root, sid, i) {
    if (sid === root.id && i === 0) return null;
    const ser = sid === root.id ? root : findNode(root, sid);
    const after = ser && ser.t === 'S' && i > 0 && ser.items[i - 1] ? ser.items[i - 1].id : null;
    return { s: sid, i, after };
  }
  // Érvényes-e a doboz bemenet-logikájának forráspontja: a sín, vagy a doboz előtti pont a doboz áramútjában
  function validTapPoint(root, boxId, tap) {
    if (!tap || (tap.s === root.id && tap.i === 0)) return true;
    const path = pathTo(root, boxId);
    return !!path && path.some(([sid, ix]) => sid === tap.s && tap.i <= ix);
  }
  // Betöltéskor: érvénytelen bemenet-forráspont (pl. 0.2.3-ban a saját logikájába húzva) → vissza a bal sínre.
  // Szándékosan NEM a fordítás része: szerkesztés közben a fordító jelezze a hibát, ne javítsa csendben.
  function repairTaps(p) {
    let n = 0;
    for (const b of p.blocks || []) for (const nw of b.networks || []) if (nw.root) walk(nw.root, (el) => {
      for (const [, ps] of pinSeriesList(el)) if (ps.tap && !validTapPoint(nw.root, el.id, ps.tap)) { delete ps.tap; n++; }
    });
    return n;
  }
  // A doboz bemenet-logikájának forráspontja egy tetszőleges pontból: null = bal sín, undefined = ide nem köthető
  function tapPoint(root, boxId, pt) {
    const nn = netNodes(root), c = nn.at(pt);
    if (c === nn.at({ s: root.id, i: 0 })) return null;
    for (const [sid, ix] of pathTo(root, boxId) || []) for (let i = 0; i <= ix; i++) if (nn.at({ s: sid, i }) === c) return makeTap(root, sid, i);
    return undefined;
  }
  // Ág kivétele a blokkjából; pts a megmaradó hálózat pontjai (követi őket)
  function takeBranch(root, p, pts) {
    const par = p.branchOf, at = par.branches.indexOf(p.branch);
    const prev = at > 0 ? par.branches[at - 1].id : null;
    par.branches.splice(at, 1);
    normalize(root, pts);
    return { items: p.branch.items, prev };
  }
  // Az újrakötött ág maradjon a korábbi szomszédja alatt, ha egy blokkban vannak
  function putLinked(root, res, prev) {
    if (!res) return false;
    const L = res.par.branches, i = L.indexOf(res.br), k = L.findIndex((b) => b.id === prev);
    if (i >= 0 && k >= 0 && k + 1 < i) L.splice(k + 1, 0, L.splice(i, 1)[0]);
    normalize(root);
    return true;
  }
  const insideOf = (node, sid) => node.id === sid || !!findNode(node, sid);
  // Nyitott leágazás végének behúzása: target = { s: sor id, i: pont } vagy { pinOf: elem id, pin }.
  // A cél bármely pont, ahová a leágazás kezdőpontjából az áram balról jobbra eljuthat (ugyanannak vagy egy szomszédos
  // ágnak a pontja is), illetve egy doboz Bool bemenete. Hamis: nem köthető (a fa ekkor módosulhatott – másolaton próbáld).
  function closeOpenBranch(root, parId, brId, target) {
    const p = findParent(root, brId);
    if (!p || !p.branchOf || !p.branch.open || !p.branch.items.length) return false;
    if (insideOf(p.branch, target.pinOf || target.s)) return false;
    const A = { s: p.parentSeries.id, i: p.parIndex }, prefer = A.s;
    const T = target.pinOf ? null : { s: target.s, i: target.i };
    const { items, prev } = takeBranch(root, p, T ? [A, T] : [A]);
    if (T) { delete p.branch.open; return putLinked(root, linkPoints(root, A, T, items, prefer), prev); }
    const box = findNode(root, target.pinOf);
    if (!box || box.t !== 'B') return false;
    const src = tapPoint(root, box.id, A);
    if (src === undefined) return false;
    const ex = box.pinNets && box.pinNets[target.pin];
    if (ex && ex.items.length) {
      const nn = netNodes(root);
      if (nn.at({ s: ex.id, i: 0 }) !== nn.at(A)) return false;
      return putLinked(root, linkPoints(root, { s: ex.id, i: 0 }, { s: ex.id, i: ex.items.length }, items, ex.id), null);
    }
    const ps = ensureIds({ t: 'S', items });
    if (src) ps.tap = src;
    box.pinNets = box.pinNets || {};
    box.pinNets[target.pin] = ps;
    if (box.pins) delete box.pins[target.pin];
    return true;
  }
  // Zárt ág elejének (side 'L') vagy végének ('R') áthelyezése egy másik pontra; a többi ág a helyén marad
  function moveBranchEnd(root, brId, side, target) {
    const p = findParent(root, brId);
    if (!p || !p.branchOf || p.branch.open || p.branchOf.branches.filter((b) => !b.open).length < 2) return false;
    if (insideOf(p.branch, target.s)) return false;
    const ser = p.parentSeries.id, k = p.parIndex;
    const fix = { s: ser, i: side === 'R' ? k : k + 1 }, T = { s: target.s, i: target.i };
    const { items, prev } = takeBranch(root, p, [fix, T]);
    return putLinked(root, side === 'R' ? linkPoints(root, fix, T, items, ser) : linkPoints(root, T, fix, items, ser), prev);
  }
  // Ág végének lekötése: újra nyitott leágazás lesz (TIA: a bekötő vezeték törlése)
  function detachBranchEnd(root, brId) {
    const p = findParent(root, brId);
    if (!p || !p.branchOf || p.branch.open || p.branchOf.branches.filter((b) => !b.open).length < 2) return false;
    p.branch.open = true;
    normalize(root);
    return true;
  }
  // Új áramút a bal sínről (elem ejtése a sínre): üres hálózatban a fő sorba kerül, különben alatta új, nyitott végű ág
  function addRung(root, els) {
    els.forEach(ensureIds);
    if (!root.items.length) { root.items.push(...els); return els; }
    openBranchAt(root, root.id, 0).br.items.push(...els);
    normalize(root);
    return els;
  }

  // Új azonosítók egy másolt részfának (sorok, ágak, doboz-bemenetek logikája is)
  function reIdTree(node) {
    delete node.id;
    if (node.t === 'S') node.items.forEach(reIdTree);
    if (node.t === 'P') node.branches.forEach(reIdTree);
    if (node.t === 'B' && node.pinNets) Object.values(node.pinNets).forEach((ps) => { reIdTree(ps); if (ps.tap) delete ps.tap; });
    return ensureIds(node);
  }
  // Egy párhuzamos ág törlése (elemeivel együtt); ha egy ág marad, a párhuzamos szerkezet feloldódik
  function removeBranch(root, brId) {
    const p = findParent(root, brId);
    if (!p || !p.branchOf) return false;
    p.branchOf.branches = p.branchOf.branches.filter((b) => b !== p.branch);
    normalize(root);
    return true;
  }
  // Kijelölésből (akár több ágon át) a legmélyebb közös sor összefüggő elemtartománya – másoláshoz, húzáshoz
  function coverItems(root, ids) {
    const want = new Set(ids);
    const has = (n) => { let f = want.has(n.id); if (!f) walkAll(n, (x) => { if (want.has(x.id)) f = true; }); return f; };
    let ser = root;
    for (;;) {
      const idx = ser.items.map((x, i) => (has(x) ? i : -1)).filter((i) => i >= 0);
      if (!idx.length) return null;
      const lo = idx[0], hi = idx[idx.length - 1];
      const one = ser.items[lo];
      if (lo === hi && one.t === 'P' && !want.has(one.id)) {
        const brs = one.branches.filter(has);
        if (brs.length === 1) { ser = brs[0]; continue; }
      }
      return { series: ser, items: ser.items.slice(lo, hi + 1) };
    }
  }
  function walkAll(n, fn) {
    fn(n);
    if (n.t === 'S') n.items.forEach((x) => walkAll(x, fn));
    else if (n.t === 'P') n.branches.forEach((x) => walkAll(x, fn));
    else for (const [, ps] of pinSeriesList(n)) walkAll(ps, fn);
  }
  // Elemek áthelyezése / másolása egy sor egy pontjára (TIA: elem húzása, Ctrl-lal másolás).
  // ids: egy sor egymás melletti elemei (srcRoot-ban); cél: dstRoot-ban a seriesId sor index pontja.
  // Visszaad: a beszúrt elemek tömbje, vagy null (érvénytelen: nem szomszédos, önmagába húzás, nincs cél).
  function moveItems(srcRoot, ids, dstRoot, seriesId, index, copy) {
    if (!ids || !ids.length) return null;
    const p = findParent(srcRoot, ids[0]);
    if (!p || !p.series) return null;
    const ser = p.series;
    const idx = ids.map((id) => ser.items.findIndex((x) => x.id === id)).filter((i) => i >= 0).sort((a, b) => a - b);
    if (idx.length !== ids.length || idx[idx.length - 1] - idx[0] + 1 !== idx.length) return null;
    const items = ser.items.slice(idx[0], idx[0] + idx.length);
    const dst = seriesId === dstRoot.id ? dstRoot : findNode(dstRoot, seriesId);
    if (!dst || dst.t !== 'S') return null;
    const at = Math.max(0, Math.min(index, dst.items.length));
    if (copy) {
      const clones = items.map((it) => reIdTree(cloneTree(it)));
      dst.items.splice(at, 0, ...clones);
      return clones;
    }
    // önmagába (a saját ágába / bemenet-logikájába) nem húzható
    if (items.some((it) => it.id === seriesId || findNode({ t: 'S', items: [it] }, seriesId))) return null;
    // ugyanarra a helyre: nincs változás
    if (dst === ser && at >= idx[0] && at <= idx[0] + idx.length) return items;
    const marker = { t: 'C', k: 'NO', op: '', id: '__mv__' + newId() };
    dst.items.splice(at, 0, marker);
    ser.items.splice(ser.items.indexOf(items[0]), items.length);
    const mp = findParent(dstRoot, marker.id);
    mp.series.items.splice(mp.index, 1, ...items);
    normalize(srcRoot);
    if (dstRoot !== srcRoot) normalize(dstRoot);
    return items;
  }

  function cloneTree(n) { return JSON.parse(JSON.stringify(n)); }

  // ------------------------------------------------------------------
  // Új projekt
  // ------------------------------------------------------------------
  function newNetwork(items) {
    return { id: newId(), title: '', comment: '', label: '', root: ensureIds({ t: 'S', items: items || [] }) };
  }
  function createProject(profileKey) {
    const pk = profileKey || 'esp32c6-supermini';
    const prof = PROFILES[pk];
    const net1 = newNetwork([
      { t: 'P', branches: [{ t: 'S', items: [{ t: 'C', k: 'NO', op: '"Start"' }] }, { t: 'S', items: [{ t: 'C', k: 'NO', op: '"Motor"' }] }] },
      { t: 'C', k: 'NC', op: '"Stop"' },
      { t: 'O', k: '=', op: '"Motor"' },
    ]);
    net1.title = 'Öntartás (start-stop kapcsolás)';
    net1.comment = 'A Start gomb (%I0.0, GPIO18) bekapcsolja a motort, a Stop gomb (%I0.1, GPIO19) kikapcsolja.';
    const net2 = newNetwork([
      { t: 'C', k: 'NO', op: '"Motor"' },
      { t: 'B', k: 'TON', dt: '', dt2: '', inst: 'IEC_Timer_0_DB', pins: { PT: 'T#3s', ET: '' } },
      { t: 'O', k: '=', op: '"Lampa"' },
    ]);
    net2.title = 'Késleltetett lámpa';
    net2.comment = 'A motor bekapcsolása után 3 másodperccel világít a lámpa.';
    return normalizeProject({
      format: 'taltosplc-project', version: 1, name: 'Projekt1', created: new Date().toISOString(),
      device: { profile: pk, name: 'PLC_1', minCycleMs: 0, maxCycleMs: 150, cycleCfg: 2, pins: cloneTree(prof.pins) },
      tags: [
        { name: 'Start', type: 'Bool', addr: '%I0.0', comment: 'Start nyomógomb (GPIO18 -> GND)' },
        { name: 'Stop', type: 'Bool', addr: '%I0.1', comment: 'Stop nyomógomb (GPIO19 -> GND)' },
        { name: 'Motor', type: 'Bool', addr: '%Q0.0', comment: 'Motor (kék LED)' },
        { name: 'Lampa', type: 'Bool', addr: '%Q0.1', comment: 'Lámpa (GPIO1)' },
      ],
      blocks: [{ name: 'Main', type: 'OB', number: 1, lang: 'LAD', comment: 'Főciklus', networks: [net1, net2] }],
      watch: [{ name: 'Megfigyelőtábla_1', rows: [{ op: '"Start"', fmt: 'Bool', modify: '' }, { op: '"Stop"', fmt: 'Bool', modify: '' }, { op: '"Motor"', fmt: 'Bool', modify: '' }, { op: '"Lampa"', fmt: 'Bool', modify: '' }] }],
    });
  }

  // ------------------------------------------------------------------
  // Projekt = több eszköz (0.4.0, TIA-szerű): { format, version: 2, name, devices: [PLC, …] }
  // Egy PLC adatai ugyanazok, mint a régi (v1) projektfájlé: { id, type: 'plc', device, tags, blocks, watch, hmi }.
  // A webes HMI a PLC-n fut, ezért a PLC `hmi` mezőjében él (null = nincs HMI); a fában külön eszközként látszik.
  // ------------------------------------------------------------------
  function emptyMain() { return { name: 'Main', type: 'OB', number: 1, lang: 'LAD', comment: 'Főciklus', networks: [newNetwork([])] }; }
  // key: a katalógustétel (CPU-típus, pl. 'taltos-c6c') vagy – régi hívásnál – a lapprofil
  function createPlc(key, name) {
    const c = catalogPlc(key) || catalogPlc('esp32c6-supermini');
    const dev = { profile: c.profile, cpu: c.key, name: name || 'PLC_1', minCycleMs: 0, maxCycleMs: 150, cycleCfg: 2, pins: catalogPins(c) };
    if (c.modules) { dev.modules = c.modules(); syncRack(dev); }
    // új PLC (0.10.0, TIA-szerűen): IP-cím és eszköznév a projektben; a projektbe illesztéskor a UI a szabad címet adja (freePlcIp)
    dev.host = hostNameFor(dev.name);
    dev.netIf = { ipMode: 'project', ip: IP_DEFAULT_BASE + '1', mask: IP_DEFAULT_MASK, gwOn: false, gw: '', nameMode: 'project', subnet: '', medium: c.eth ? 'eth' : 'wifi' };
    if (c.comm && (c.pins || c.modules)) dev.modbus = modbusDefaults(c.profile);
    return normalizeProject({ format: 'taltosplc-project', version: 1, id: newId(), type: 'plc', device: dev, tags: [], blocks: [emptyMain()], watch: [], hmi: null });
  }
  function createSolution(name) {
    return { format: 'taltosplc-project', version: 2, name: name || 'Projekt1', created: new Date().toISOString(), devices: [] };
  }
  const isSolution = (p) => !!(p && p.format === 'taltosplc-project' && Array.isArray(p.devices));
  // Régi (egy-PLC-s) projekt vagy példa → v2 projekt. A 0.3.0 üres alap-HMI-je nem lesz eszköz.
  function toSolution(p) {
    if (!p || p.format !== 'taltosplc-project') throw new Error('Ez nem TaltosPLC projektfájl.');
    if (isSolution(p)) return p;
    const sol = createSolution(p.name || 'Projekt1');
    if (p.created) sol.created = p.created;
    const plc = Object.assign({}, p);
    for (const k of ['name', 'created', 'saved', 'studio', 'version']) delete plc[k];
    plc.version = 1; plc.type = 'plc'; plc.id = plc.id || newId();
    if (plc.hmi && !hmiHasContent(plc)) plc.hmi = null;
    sol.devices.push(plc);
    sol.converted = true;
    return sol;
  }
  function normalizeSolution(sol) {
    sol = toSolution(sol);
    sol.name = sol.name || 'Projekt1';
    sol.devices = sol.devices.filter((d) => d && (d.type === 'plc' || d.type === 'mbdev' || d.type === 'hmipanel' || d.type === 'netsw'));
    sol.descriptors = Array.isArray(sol.descriptors) ? sol.descriptors.filter((x) => x && x.format === TDD_FORMAT && x.id) : [];
    sol.subnets = Array.isArray(sol.subnets) ? sol.subnets.filter((x) => x && x.id).map((x) => ({ id: x.id, name: String(x.name || 'TaltosNet') })) : [];
    const ids = new Set();
    for (const d of sol.devices) {
      if (!d.id || ids.has(d.id)) d.id = newId();
      ids.add(d.id);
      if (d.type === 'mbdev') {
        d.name = d.name || 'Eszkoz'; d.slave = +d.slave || 1; d.periodMs = +d.periodMs || 1000;
        d.iAddr = d.iAddr || ''; d.qAddr = d.qAddr || ''; d.statusAddr = d.statusAddr || ''; d.master = d.master || null; d.pos = d.pos || null;
        d.conn = d.conn === 'eth' ? 'eth' : 'rtu'; d.ip = String(d.ip || '').trim();   // 0.21.0: Modbus TCP-s terepi eszköz
        d.scaleAddr = d.scaleAddr || ''; d.scaling = d.scaling && typeof d.scaling === 'object' ? d.scaling : {};
        if ('fixAddr' in d) { if (d.fixAddr && d.statusAddr) d.statusFix = true; delete d.fixAddr; }   // 0.6.3: lásd ioAuto
        const t = findTdd(sol, d.tdd); if (t && t.station) stationInit(d, true);   // a 0.32.0 előtti projekt állomása már megkapta a nevét
        continue;
      }
      if (d.type === 'netsw') { d.name = d.name || 'Switch'; d.model = SWITCH_MODELS[d.model] ? d.model : 'sw8'; d.subnet = subnetById(sol, d.subnet) ? d.subnet : ''; d.pos = d.pos || null; continue; }
      if (d.type === 'hmipanel') {
        d.model = PANEL_MODELS[d.model] ? d.model : 'tpanel7'; d.name = d.name || 'Panel';
        d.conn = PANEL_CONNS[d.conn] ? d.conn : 'rtu'; d.slave = +d.slave || 10; d.periodMs = +d.periodMs || 200;
        d.host = d.host || hostNameFor(d.name); d.ip = d.ip || ''; d.statusAddr = d.statusAddr || ''; d.master = d.master || null; d.pos = d.pos || null;
        if ('fixAddr' in d) { if (d.fixAddr && d.statusAddr) d.statusFix = true; delete d.fixAddr; }
        if (!d.hmi || typeof d.hmi !== 'object') {
          const m = d.master && sol.devices.find((x) => x.type === 'plc' && x.id === d.master);
          d.hmi = m && m.hmi && Array.isArray(m.hmi.screens) && hmiHasContent(m) ? copyHmi(m.hmi) : null;
        }
        normalizePanelHmi(d);
        continue;
      }
      d.format = 'taltosplc-project';
      normalizeProject(d);
      d.watch = d.watch || [];
      d.device.host = d.device.host || hostNameFor(d.device.name);
      normalizeComm(d);
      if (d.hmi) d.hmi.name = d.hmi.name || 'HMI_' + d.device.name.replace(/^PLC_?/i, '');
    }
    const plcIds = new Set(plcsOf(sol).map((p) => p.id));
    for (const d of sol.devices) if ((d.type === 'mbdev' || d.type === 'hmipanel') && d.master && !plcIds.has(d.master)) d.master = null;
    for (const p of plcsOf(sol)) { const L = p.device.mbLink; if (L.master && (L.master === p.id || !plcIds.has(L.master))) L.master = null; }
    for (const p of plcsOf(sol)) if (p.device.netIf.subnet && !subnetById(sol, p.device.netIf.subnet)) p.device.netIf.subnet = '';
    // CPU-típus (2026-12-10: Táltos C6 / C6C, S3 / S3C): régi projektben a lapprofilból – ha RS485-öt használ, a „C” változat
    for (const p of plcsOf(sol)) {
      if (p.device.cpu && catalogPlc(p.device.cpu)) continue;
      const used = rtuUsed(sol, p);
      const base = catalogPlc(p.device.profile) ? p.device.profile : 'esp32c6-supermini', pair = { 'esp32c6-supermini': 'taltos-c6c', 'taltos-s3': 'taltos-s3c' }[base];
      p.device.cpu = used && pair ? pair : base;
    }
    ensureHwIds(sol);
    if (sol.sysEdit !== true) delete sol.sysEdit;   // Projektbeállítások: az eszközblokkok szerkeszthetők (0.24.0), alapból nem
    // a projekt tere (0.22.0); régi projektben hiányzik (a UI az éppen választott teret adja neki), de fiktív eszközzel mindig Gyakorlótér
    if (fictiveOf(sol).length) sol.space = 'sim';
    else if (!has(SPACES, sol.space)) delete sol.space;
    return sol;
  }
  // használja-e a projekt a PLC RS485-portját (a kikapcsolt kézi Modbus mellett is él, ha van rákötve valami)
  function rtuUsed(sol, p) {
    const d = p.device;
    return !!((d.modbus && d.modbus.enabled) || (d.mbServer && d.mbServer.rtu) || (d.mbLink && d.mbLink.master && d.mbLink.conn === 'rtu') || linkSlavesOf(sol, p.id).some((x) => x.device.mbLink.conn === 'rtu')
      || sol.devices.some((x) => (x.type === 'mbdev' || x.type === 'hmipanel') && x.conn === 'rtu' && x.master === p.id));
  }
  // ---- A Studio két tere (0.22.0) ----
  // 'sim' = Gyakorlótér: minden csak szimulátorban (és a Táltos Gyárral) fut, szimulált PLC-kkel és hálózati eszközökkel;
  // 'plc' = PLC-tér: valódi PLC-kre tölthető projekt, csak valódi eszközökkel. A projektfájl `space` mezője.
  const SPACES = { sim: { name: 'Gyakorlótér' }, plc: { name: 'PLC-tér' } };
  // csak a Gyakorlótérben létező eszköz: szimulált CPU, szimulációs terepi eszköz, switch (valódi CPU-n még nincs vezetékes Ethernet)
  const isFictive = (d) => (d.type === 'plc' ? isVirtual(d.device) : d.type === 'mbdev' ? has(SIM_DEVS, d.tdd) : d.type === 'netsw');
  const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
  const fictiveOf = (sol) => (sol ? sol.devices.filter(isFictive) : []);
  function hostNameFor(name) {
    const s = String(name || 'plc').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 24);
    return 'taltos-' + (s || 'plc');
  }
  const plcsOf = (sol) => (sol ? sol.devices.filter((d) => d.type === 'plc') : []);
  function uniqueDeviceName(sol, base) {
    const used = new Set();
    for (const d of plcsOf(sol)) { used.add(d.device.name.toLowerCase()); if (d.hmi) used.add(String(d.hmi.name).toLowerCase()); }
    for (const d of sol.devices) if (d.type !== 'plc') used.add(String(d.name).toLowerCase());
    for (let i = 1; ; i++) { const n = base + '_' + i; if (!used.has(n.toLowerCase())) return n; }
  }
  // Projekt szintű ellenőrzés: egyedi nevek és gépnevek (a hálózaton több PLC is lesz)
  function checkSolution(sol) {
    const errors = [], names = new Map(), hosts = new Map();
    for (const d of plcsOf(sol)) {
      const list = [[d.device.name, d.id]].concat(d.hmi ? [[d.hmi.name, d.id]] : []);
      for (const [n, id] of list) {
        const k = String(n || '').trim().toLowerCase();
        if (!k) errors.push({ plc: id, msg: 'Az eszköznek nincs neve.' });
        else if (names.has(k)) errors.push({ plc: id, msg: `Két eszköz neve azonos: ${n}` });
        names.set(k, id);
      }
      const hk = String(d.device.host || '').toLowerCase();
      if (hk && hosts.has(hk)) errors.push({ plc: d.id, msg: `${d.device.name}: a gépnév (${d.device.host}) már foglalt – ${hosts.get(hk)} használja.` });
      hosts.set(hk, d.device.name);
    }
    for (const d of sol.devices) if (d.type !== 'plc') {
      const k = String(d.name || '').trim().toLowerCase();
      if (names.has(k)) errors.push({ plc: d.master, msg: `Két eszköz neve azonos: ${d.name}` });
      names.set(k, d.id);
      if (d.type === 'hmipanel' && d.conn !== 'rtu') {
        const hk = String(d.host || '').toLowerCase();
        if (hk && hosts.has(hk)) errors.push({ plc: d.master, msg: `${d.name}: az eszköznév (${d.host}) már foglalt – ${hosts.get(hk)} használja.` });
        hosts.set(hk, d.name);
      }
    }
    return errors;
  }

  // Lábkiosztás cseréje (pl. „Alapértelmezett kiosztás”): a program bit-címei kövessék a lábakat.
  // Visszaad: { map: { '%I0.1': '%I0.0', … }, gone: ['%I0.0'], used: { gone: [...], bytes: bool } }
  function pinRemap(plc, newPins) {
    const key = (x) => x.kind + ':' + (isMcp(x) ? 'mcp' + x.mcp + '.' + x.ch : x.gpio);
    const byPin = new Map(newPins.filter((x) => x.addr && (x.kind === 'DI' || x.kind === 'DO')).map((x) => [key(x), x.addr]));
    const map = {}, gone = [];
    for (const x of plc.device.pins) {
      if (!x.addr || !(x.kind === 'DI' || x.kind === 'DO')) continue;
      const to = byPin.get(key(x));
      if (!to) gone.push(x.addr); else if (to !== x.addr) map[x.addr] = to;
    }
    // a megszűnő cím az új kiosztásban más lábat jelenthet → kiürítjük (a fordító jelzi), nem mutathat csendben máshová
    for (const a of gone) if (!(a in map)) map[a] = '';
    const usedGone = new Set(), all = [];
    let bytes = false;
    const visit = (op) => {
      const a = normBitAddr(op);
      if (a && gone.indexOf(a) >= 0) usedGone.add(a);
      if (/^%?[IQ][BWD]\d/i.test(String(op || '').trim())) bytes = true;
    };
    eachPlcOperand(plc, (op) => { visit(op); all.push(op); return op; });
    for (const t of plc.tags) visit(t.addr);
    return { map, gone, used: { gone: Array.from(usedGone), bytes }, changes: Object.keys(map).filter((a) => map[a]).length };
  }
  function normBitAddr(op) {
    const m = /^%?([IQ])\s*(\d+)\.([0-7])$/i.exec(String(op || '').trim());
    return m ? '%' + m[1].toUpperCase() + (+m[2]) + '.' + m[3] : null;
  }
  // Minden operandus a PLC-ben (hálózatok, megfigyelőtáblák, HMI); fn visszatérési értéke az új operandus
  function eachPlcOperand(plc, fn) {
    for (const bl of plc.blocks) {
      if (!bl.networks) continue;
      for (const net of bl.networks) walk(net.root, (el) => {
        if (el.op) el.op = fn(el.op);
        if (el.mem) el.mem = fn(el.mem);
        if (el.pins) for (const k in el.pins) if (el.pins[k]) el.pins[k] = fn(el.pins[k]);
      });
    }
    for (const w of plc.watch || []) for (const r of w.rows) if (r.op) r.op = fn(r.op);
    if (plc.hmi) for (const sc of plc.hmi.screens) for (const o of sc.objects) if (o.tag) o.tag = fn(o.tag);
  }
  // A címek átírása egyszerre (a csere nem láncolódik: %I0.1→%I0.0 és %I0.2→%I0.1 is helyes)
  function applyPinRemap(plc, map) {
    const f = (op) => { const a = normBitAddr(op); return a && a in map ? map[a] : op; };
    eachPlcOperand(plc, f);
    for (const t of plc.tags) t.addr = f(t.addr);
  }

  // ---- Szimulált CPU (Táltos SIM, 0.18.0) ----
  // Nincs mögötte lap: csak a szimulátorban (és az élő kapcsolaton a Táltos Gyárban) fut. Az I/O-t modulsor adja, mint a
  // moduláris ipari PLC-ken: `device.modules = [{ id, t, at }]` (at = kezdőbájt). A csatornák a `device.pins`-ben vannak
  // ({ addr, kind, mod, ch, comment, hwRise, hwFall }, GPIO nélkül) – a `syncRack` a modulsorból állítja elő őket.
  const SIM_CPU = 'taltos-sim';
  const SIM_MODULES = {
    DI16: { name: 'DI 16', kind: 'DI', ch: 16, bytes: 2, order: 'TSIM-DI16', desc: '16 digitális bemenet' },
    DI32: { name: 'DI 32', kind: 'DI', ch: 32, bytes: 4, order: 'TSIM-DI32', desc: '32 digitális bemenet' },
    DQ16: { name: 'DQ 16', kind: 'DO', ch: 16, bytes: 2, order: 'TSIM-DQ16', desc: '16 digitális kimenet' },
    DQ32: { name: 'DQ 32', kind: 'DO', ch: 32, bytes: 4, order: 'TSIM-DQ32', desc: '32 digitális kimenet' },
    AI8: { name: 'AI 8', kind: 'AI', ch: 8, bytes: 16, order: 'TSIM-AI8', desc: '8 analóg bemenet, 0…27648' },
  };
  const isVirtual = (dev) => { const p = dev && PROFILES[dev.profile]; return !!(p && p.virtual); };
  const maxImageOf = (dev) => (isVirtual(dev) ? MAX_IMAGE_SIM : MAX_IMAGE);
  const modArea = (t) => (SIM_MODULES[t].kind === 'DO' ? AREA.Q : AREA.I);
  // a csatornák a modulsorból; a csatorna megjegyzése és megszakítása (modul + csatorna szerint) megmarad
  function syncRack(dev) {
    const old = new Map((dev.pins || []).filter((p) => p.mod).map((p) => [p.mod + ':' + p.ch, p]));
    const ids = new Set();
    dev.modules = (Array.isArray(dev.modules) ? dev.modules : []).filter((m) => m && Object.prototype.hasOwnProperty.call(SIM_MODULES, m.t));
    for (const m of dev.modules) { if (!m.id || ids.has(m.id)) m.id = newId(); ids.add(m.id); m.at = Math.max(0, Math.round(+m.at) || 0); }
    dev.pins = dev.modules.flatMap((m) => {
      const M = SIM_MODULES[m.t], L = M.kind === 'DO' ? 'Q' : 'I';
      return Array.from({ length: M.ch }, (_, ch) => Object.assign({ comment: '' }, old.get(m.id + ':' + ch), { addr: M.kind === 'AI' ? `%IW${m.at + ch * 2}` : `%${L}${m.at + (ch >> 3)}.${ch & 7}`, kind: M.kind, mod: m.id, ch }));
    });
    return dev;
  }
  // első szabad kezdőbájt; `taken`: a területen máshol (pl. hálózati eszközben) használt bájtok. -1, ha nincs hely
  function freeModuleAt(dev, t, taken) {
    const used = new Set(taken || []), n = SIM_MODULES[t].bytes, size = AREA_SIZE[modArea(t)];
    for (const m of dev.modules || []) if (modArea(m.t) === modArea(t)) for (let b = m.at; b < m.at + SIM_MODULES[m.t].bytes; b++) used.add(b);
    for (let o = 0; o + n <= size; o += 2) { let ok = true; for (let b = o; b < o + n; b++) if (used.has(b)) { ok = false; break; } if (ok) return o; }
    return -1;
  }
  function addModule(dev, t, taken) {
    const at = freeModuleAt(dev, t, taken); if (at < 0) return null;
    const m = { id: newId(), t, at };
    dev.modules = (dev.modules || []).concat([m]); syncRack(dev);
    return m;
  }
  // a digitális csatornák bővítése, hogy a felsorolt bitcímek mind meglegyenek (a meglévő modulok nem mozdulnak)
  function growRack(dev, addrs) {
    let n = 0;
    const has = new Set((dev.pins || []).map((p) => p.addr));
    for (const s of addrs || []) {
      const a = parseAddress(s);
      if (!a || a.db !== undefined || a.width !== 0 || a.area > AREA.Q || a.offset >= AREA_SIZE[a.area] || has.has(a.text)) continue;
      const k = a.area === AREA.I ? 'DI' : 'DQ', busy = new Set();
      for (const m of dev.modules) if (modArea(m.t) === a.area) for (let b = m.at; b < m.at + SIM_MODULES[m.t].bytes; b++) busy.add(b);
      const fit = (at, len) => { if (at < 0 || at + len > AREA_SIZE[a.area]) return false; for (let b = at; b < at + len; b++) if (busy.has(b)) return false; return true; };
      const q = [[k + '32', a.offset & ~3], [k + '16', a.offset & ~1], [k + '16', a.offset], [k + '16', a.offset - 1]].find(([t, at]) => fit(at, SIM_MODULES[t].bytes));
      if (!q) continue;
      dev.modules.push({ id: newId(), t: q[0], at: q[1] }); syncRack(dev); n++;
      for (const p of dev.pins) has.add(p.addr);
    }
    return n;
  }
  function rackProblems(dev) {
    const out = [], used = { 0: new Map(), 1: new Map() };
    (dev.modules || []).forEach((m, i) => {
      const M = SIM_MODULES[m.t], ar = modArea(m.t), L = AREA_LETTER[ar], me = `${i + 1}. hely (${M.name})`;
      if (m.at + M.bytes > AREA_SIZE[ar]) { out.push({ mod: m.id, msg: `${me}: a kezdőcím (%${L}B${m.at}) túl nagy, a modul ${M.bytes} bájtja nem fér el a ${AREA_SIZE[ar]} bájtos ${L}-területen.` }); return; }
      if (M.kind === 'AI' && m.at & 1) out.push({ mod: m.id, msg: `${me}: analóg modul csak páros bájton kezdődhet.` });
      let hit = '';
      for (let b = m.at; b < m.at + M.bytes; b++) { if (used[ar].has(b)) hit = hit || used[ar].get(b); else used[ar].set(b, me); }
      if (hit) out.push({ mod: m.id, msg: `${me}: a címei ütköznek ezzel: ${hit}.` });
    });
    return out;
  }
  // CPU-típus váltása: a lap alapkiosztása; szimulált CPU-nál a modulsor úgy bővül, hogy a `need` címek is meglegyenek
  function setCpu(plc, key, need) {
    const c = catalogPlc(key); if (!c) throw new Error('Ismeretlen CPU-típus: ' + key);
    const d = plc.device, was = isVirtual(d), other = d.profile !== c.profile;
    d.cpu = c.key; d.profile = c.profile;
    delete d.w5500; if (other) delete d.i2c;   // a bővítők lábai laponként mások
    if (isVirtual(d)) {
      if (!was || !Array.isArray(d.modules)) { d.modules = c.modules(); d.pins = []; }
      syncRack(d); growRack(d, need);
      delete d.i2c;
    } else { delete d.modules; d.pins = catalogPins(c); }
    // valódi lapra visszaváltva az RS485 lábai is a lap alapértelmezései
    const mb = modbusDefaults(c.profile);
    if (c.comm && !d.modbus) d.modbus = mb;
    else if (d.modbus && other && !isVirtual(d)) Object.assign(d.modbus, { tx: mb.tx, rx: mb.rx, de: mb.de });
    return plc;
  }

  // Eszközkatalógus (TIA: „Új eszköz hozzáadása”). A korlátok a kiválasztáskor látszanak.
  // `cores`: egymagos lapon a WiFi ugyanazon a magon fut, mint a PLC-ciklus.
  const DEVICE_CATALOG = {
    plc: [
      // Termékcsalád (2026-12-10): a „C” (communication) változat RS485-ös ipari kommunikációval (Modbus RTU master)
      // `planned`: még nincs kész hardver – a katalógusban látszik, de nem választható (régi projektben megmarad). `raw`: nyers lap, bővítőmodulokkal.
      { key: 'taltos-c6', profile: 'esp32c6-supermini', comm: false, planned: true, group: 'Táltos PLC', name: 'Táltos C6', order: 'TPLC-C6', status: 'tervezett',
        cores: 1, desc: 'A belépő Táltos CPU: ESP32-C6 SuperMini modul hordozólapon, előre kiosztott I/O-val (24 V-os bemenetek, MOSFET-es kimenetek). Ipari kommunikáció nélkül – RS485-höz / Modbushoz a Táltos C6C kell.',
        specs: [['Processzor', 'ESP32-C6, 1 mag, 160 MHz (RISC-V)'], ['Digitális bemenet', '9 (%I0.0–%I1.0)'], ['Digitális kimenet', '6 (%Q0.0–%Q0.5)'], ['Analóg bemenet', 'külső ADS1115 modullal (I2C), 0–10 V'], ['Remanens adatok', 'igen (M-bájtok és DB-k)'], ['Kommunikáció', 'USB (letöltés, online), WiFi 2,4 GHz (webes HMI)'], ['Firmware', 'egygombos telepítés a Studióból']],
        limits: ['A lábak 3,3 V-os logikai szintűek – hordozólap nélkül közvetlenül nem köthető rájuk 24 V.', 'Egymagos: bekapcsolt WiFi (webes HMI) mellett a ciklusidő néhány ms-ot ingadozhat.', 'Saját analóg bemenete nincs kivezetve – analóg jelhez ADS1115 kell.', 'Nincs RS485 (Modbus RTU) – ehhez a Táltos C6C kell.', 'Programletöltés, RUN/STOP csak USB-n (biztonsági okból).'] },
      { key: 'taltos-c6c', profile: 'esp32c6-supermini', comm: true, group: 'Táltos PLC', name: 'Táltos C6C', order: 'TPLC-C6C', status: 'prototípus',
        cores: 1, desc: 'Ipari kommunikációs (C = communication) változat: a Táltos C6 RS485-porttal – Modbus RTU master, terepi eszközök (érzékelők, távadók) az Eszközök és hálózatok nézetben. A GPIO6/7 az RS485-é, ezért 7 digitális bemenete van.',
        // 2026-12-11: a C6C nyák bemeneti sorához igazított sorrend (a hordozólapon a legkevesebb keresztezés).
        // 2026-12-16 (Studio 0.6.9, C6C v1.1 nyák): a sorkapcson fordított a sorrend (az első kapocs volt a %I0.6) → megfordítva:
        // folytonos %I0.0–%I0.6: GPIO 17, 0, 21, 20, 19, 18, 14 (a GPIO6/7 az RS485-é). A régi sorrend: `oldDi` (csak felismeréshez).
        oldDi: [[14, 18, 19, 20, 21, 0, 17]],
        pins: (prof) => {
          const di = [17, 0, 21, 20, 19, 18, 14];
          const by = new Map(prof.pins.map((x) => [+x.gpio, x]));
          return di.map((g, i) => Object.assign({}, by.get(g), { addr: '%I0.' + i, comment: 'GND-re kötve = 1' }))
            .concat(prof.pins.filter((x) => x.kind !== 'DI' && x.kind !== 'PFAIL'));
        },
        // 2026-12-13: a nyákon a GPIO16 a tápkimaradás-érzékelő (4N25, R22 felhúzó a lapon): tápvesztéskor magas → invertálás és belső felhúzó nélkül.
        // 2026-12-14 (Studio 0.5.3): opcionális, alapból KI – kész hordozólap nélkül a lebegő GPIO16 hamis tápkimaradást jelezne (kimenetek ki).
        pfail: { addr: '', kind: 'PFAIL', gpio: 16, invert: false, pullup: false, comment: 'Tápkimaradás-érzékelő (a hordozólapon)' },
        specs: [['Processzor', 'ESP32-C6, 1 mag, 160 MHz (RISC-V)'], ['Digitális bemenet', '7 (%I0.0–%I0.6)'], ['Digitális kimenet', '6 (%Q0.0–%Q0.5)'], ['Analóg bemenet', '4 × 0–10 V (ADS1115, I2C)'], ['Ipari kommunikáció', 'RS485, Modbus RTU master (TX GPIO6, RX GPIO7), legfeljebb 16 lekérdezés'], ['Remanens adatok', 'igen; tápkimaradás-érzékelő (GPIO16) a hordozólappal, bekapcsolható'], ['Kommunikáció', 'USB, WiFi 2,4 GHz (webes HMI)'], ['Firmware', '0.3.9 vagy újabb']],
        limits: ['Egymagos: WiFi és Modbus mellett a ciklusidő néhány ms-ot ingadozhat (a Modbus a háttérben fut, a ciklust nem várakoztatja).', 'Az RS485-höz TTL–RS485 átalakító kell (pl. automatikus irányváltású „SCM” modul 3,3 V-ról).', 'Egy buszon legfeljebb 16 lekérdezés; minden eszköznek más slave-címe legyen.', 'Programletöltés, RUN/STOP csak USB-n.'] },
      { key: 'taltos-s3', profile: 'taltos-s3', comm: false, planned: true, group: 'Táltos PLC', name: 'Táltos S3', order: 'TPLC-S3', status: 'tervezett',
        pins: (prof) => prof.pins.filter((x) => x.kind !== 'PFAIL'), pfail: { addr: '', kind: 'PFAIL', gpio: 9, invert: false, pullup: false, comment: 'Tápkimaradás-érzékelő (a hordozólapon)' },
        cores: 2, desc: 'A nagyobb Táltos CPU: ESP32-S3 (2 mag, 16 MB flash, 8 MB PSRAM) hordozólapon, 14 bemenet, 10 kimenet, 4 analóg bemenet, tápkimaradás-érzékelő. Gyors bemenetek és impulzuskimenet (léptetőmotor) a firmware következő lépése.',
        specs: [['Processzor', 'ESP32-S3, 2 mag, 240 MHz, 16 MB flash, 8 MB PSRAM'], ['Digitális bemenet', '14 (%I0.0–%I1.5), ebből 4 gyors (H11L1)'], ['Digitális kimenet', '10 (%Q0.0–%Q1.1), ebből 4 impulzuskimenet-képes'], ['Analóg bemenet', '4 × 0–10 V (ADS1115, %IW2–%IW8)'], ['Remanens adatok', 'igen, tápkimaradás-érzékelővel (GPIO9)'], ['Kommunikáció', 'natív USB, WiFi 2,4 GHz (webes HMI)']],
        limits: ['Tervezett hordozólap – a lábkiosztás a végleges kapcsolási rajzzal még változhat.', 'Gyors számláló és impulzuskimenet még nincs a firmware-ben (a bekötésük kész).', 'Nincs RS485 (Modbus RTU) – ehhez a Táltos S3C kell.', 'Programletöltés, RUN/STOP csak USB-n.'] },
      { key: 'taltos-s3c', profile: 'taltos-s3', comm: true, planned: true, group: 'Táltos PLC', name: 'Táltos S3C', order: 'TPLC-S3C', status: 'tervezett',
        cores: 2, desc: 'A Táltos S3 ipari kommunikációs (C) változata RS485-porttal (Modbus RTU master). Az RS485 a GPIO8/3-at kapja, ezért 12 digitális bemenete van.',
        pins: (prof) => prof.pins.filter((x) => +x.gpio !== 8 && +x.gpio !== 3 && x.kind !== 'PFAIL'), pfail: { addr: '', kind: 'PFAIL', gpio: 9, invert: false, pullup: false, comment: 'Tápkimaradás-érzékelő (a hordozólapon)' },
        specs: [['Processzor', 'ESP32-S3, 2 mag, 240 MHz, 16 MB flash, 8 MB PSRAM'], ['Digitális bemenet', '12 (%I0.0–%I1.3), ebből 4 gyors (H11L1)'], ['Digitális kimenet', '10 (%Q0.0–%Q1.1), ebből 4 impulzuskimenet-képes'], ['Analóg bemenet', '4 × 0–10 V (ADS1115)'], ['Ipari kommunikáció', 'RS485, Modbus RTU master (TX GPIO8, RX GPIO3)'], ['Kommunikáció', 'natív USB, WiFi 2,4 GHz (webes HMI)']],
        limits: ['Tervezett hordozólap – a lábkiosztás még változhat.', 'Az RS485-höz TTL–RS485 átalakító kell.', 'Egy buszon legfeljebb 16 lekérdezés.', 'Programletöltés, RUN/STOP csak USB-n.'] },
      // a lábkiosztás előzetes: a végleges a felhasználó kapcsolási rajza és nyákterve alapján kerül be
      { key: 'taltos-s3ec', profile: 'taltos-s3', comm: true, eth: true, planned: true, group: 'Táltos PLC', name: 'Táltos S3EC', order: 'TPLC-S3EC', status: 'következő',
        cores: 2, desc: 'A következő saját hardver: ESP32-S3 alapú PLC vezetékes Ethernettel (E) és RS485 soros porttal (C). A kieső bemeneteket I2C-s I/O-bővítő pótolja.',
        pins: (prof) => prof.pins.filter((x) => ![8, 3, 12, 13, 14].includes(+x.gpio) && x.kind !== 'PFAIL').map((x, i) => (x.kind === 'DI' ? Object.assign({}, x, { addr: `%I${i >> 3}.${i & 7}` }) : x)), pfail: { addr: '', kind: 'PFAIL', gpio: 9, invert: false, pullup: false, comment: 'Tápkimaradás-érzékelő (a hordozólapon)' },
        specs: [['Processzor', 'ESP32-S3, 2 mag, 240 MHz, 16 MB flash, 8 MB PSRAM'], ['Digitális bemenet', '9, ebből 4 gyors (H11L1); a többi I/O-bővítőn (MCP23017)'], ['Digitális kimenet', '10 (%Q0.0–%Q1.1)'], ['Analóg bemenet', '4 × 0–10 V (ADS1115)'], ['Ipari kommunikáció', 'RS485 (Modbus RTU)'], ['Hálózat', 'Ethernet (W5500), WiFi 2,4 GHz']],
        limits: ['Tervezett hardver – a végleges lábkiosztás a kapcsolási rajzzal és a nyáktervvel készül el.', 'Az I/O-bővítőt a firmware még nem kezeli; a vezetékes Ethernet a végleges lábkiosztással kerül be.'] },
      { key: SIM_CPU, profile: SIM_CPU, comm: true, eth: true, group: 'Szimulált PLC', name: 'Táltos SIM', order: 'TPLC-SIM', status: 'csak szimulátor',
        cores: 2, desc: 'Fiktív, moduláris PLC sok be- és kimenethez. Nincs mögötte valódi lap: a Studio szimulátora futtatja, és élő kapcsolaton a Táltos Gyár nagy gépeit is hajtja. Az I/O-t az Eszközkonfiguráció modulsorában bővítheted.',
        modules: () => ['DI32', 'DI32', 'DQ32', 'DQ32'].map((t, i) => ({ id: newId(), t, at: (i & 1) * 4 })),
        specs: [['Futtatja', 'a Studio szimulátora'], ['Induló kiépítés', '64 DI és 64 DQ (4 modul)'], ['Bővíthető', 'legfeljebb 512 DI és 512 DQ (%I0.0–%I63.7, %Q0.0–%Q63.7)'], ['Modulok', Object.values(SIM_MODULES).map((m) => m.name).join(', ')], ['Betöltési memória', '64 kB (a valódi lapokon 16 kB)'], ['Portok', 'Ethernet, WiFi, RS485'], ['Kommunikáció', 'TáltosNet, TáltosBus és PUT/GET a projekt többi szimulált PLC-jével; terepi és szimulációs eszközök RS485-ön vagy Etherneten']],
        limits: ['Valódi PLC-re nem tölthető le, csak a szimulátorba.', 'Ha a programot később valódi lapra viszed, a CPU-típust váltani kell, és a program csak annak a be- és kimeneteit használhatja.', 'Az analóg és a digitális bemeneti modulok ugyanazon a 64 bájtos I-területen osztoznak.'] },
      { key: 'esp32c3-supermini', profile: 'esp32c3-supermini', comm: true, raw: true, group: 'Nyers lapok', name: 'ESP32-C3 SuperMini', order: 'DEV-ESP32-C3', status: '',
        cores: 1, desc: 'Kis, olcsó ESP32-C3 modul kevés lábbal.',
        specs: [['Processzor', 'ESP32-C3, 1 mag, 160 MHz (RISC-V)'], ['Alap I/O', '3 DI, 2 DO, 1 AI'], ['Kommunikáció', 'USB, WiFi 2,4 GHz']],
        limits: ['Kevés szabad láb (13), ezért vezetékes Ethernet nem vehető fel hozzá.', 'Egymagos: WiFi mellett a ciklusidő ingadozhat.', 'Analóg bemenet csak ADC1-es lábon (0–4).'] },
      { key: 'esp32c6-supermini', profile: 'esp32c6-supermini', comm: true, raw: true, group: 'Nyers lapok', name: 'ESP32-C6 SuperMini', order: 'DEV-ESP32-C6', status: '',
        cores: 1, desc: 'A Táltos C6C-ben is használt ESP32-C6 modul önmagában, hordozólap nélkül. A bővítőket (RS485, analóg bemenet, I/O-bővítő) az Eszközkonfigurációban veheted fel, ajánlott lábkiosztással.',
        specs: [['Processzor', 'ESP32-C6, 1 mag, 160 MHz (RISC-V)'], ['Alap I/O', '9 DI (%I0.0–%I1.0), 6 DO (%Q0.0–%Q0.5)'], ['Bővítők', 'RS485, analóg bemenet, I/O-bővítő, tápkimaradás-érzékelő'], ['Remanens adatok', 'igen (M-bájtok és DB-k)'], ['Kommunikáció', 'USB (letöltés, online), WiFi 2,4 GHz (webes HMI)']],
        limits: ['A lábak 3,3 V-os logikai szintűek – közvetlenül nem köthető rájuk 24 V.', 'A bővítők a lábakból vesznek el: RS485-tel 7 bemenet marad (I/O-bővítővel pótolható).', 'Vezetékes Ethernet nem vehető fel hozzá: kevés a láb.', 'Egymagos: bekapcsolt WiFi mellett a ciklusidő néhány ms-ot ingadozhat.'] },
      { key: 'esp32s3-devkit', profile: 'esp32s3-devkit', comm: true, raw: true, group: 'Nyers lapok', name: 'ESP32-S3 DevKitC', order: 'DEV-ESP32-S3', status: '',
        cores: 2, desc: 'ESP32-S3 fejlesztőlap sok szabad lábbal – a tervezett Táltos S3-család alapja (gyors számláló, impulzuskimenet később).',
        specs: [['Processzor', 'ESP32-S3, 2 mag, 240 MHz'], ['Alap I/O', '3 DI, 2 DO, 1 AI (bővíthető)'], ['Analóg bemenet', 'beépített ADC (csak ADC1-es lábak)'], ['Kommunikáció', 'USB, WiFi 2,4 GHz, Ethernet W5500-zal']],
        limits: ['Szabad GPIO-kiosztás – haladó beállítás.', 'Analóg bemenet csak ADC1-es lábon (1–10): az ADC2-t a WiFi lefoglalja.', 'N16R8 változaton a GPIO35–37 a PSRAM-é.', 'Gyors számláló és impulzuskimenet még nincs a firmware-ben.'] },
      { key: 'esp32-devkit', profile: 'esp32-devkit', comm: true, raw: true, group: 'Nyers lapok', name: 'ESP32 DevKit (WROOM)', order: 'DEV-ESP32', status: '',
        cores: 2, desc: 'Általános ESP32 fejlesztőlap szabad GPIO-kiosztással. Kísérletezéshez; a lábkiosztást neked kell összeállítanod.',
        specs: [['Processzor', 'ESP32, 2 mag, 240 MHz'], ['Alap I/O', '4 DI, 4 DO, 1 AI (bővíthető)'], ['Analóg bemenet', 'beépített ADC (csak ADC1-es lábak)'], ['Kommunikáció', 'USB (soros átalakító), WiFi 2,4 GHz, Ethernet W5500-zal']],
        limits: ['Szabad GPIO-kiosztás – a foglalt és indításkor jelet adó lábakra figyelni kell.', 'Analóg bemenet csak ADC1-es lábon (32–39): az ADC2-t a WiFi lefoglalja.', 'A beépített ADC pontatlan (nemlineáris, ±5 %), 0–3,3 V.', 'Programletöltés, RUN/STOP csak USB-n.'] },
    ],
    hmi: [
      { key: 'webhmi', group: 'Webes HMI', name: 'Webes HMI (a PLC-n fut)', order: 'TPLC-WEBHMI', status: 'új',
        desc: 'A PLC weboldalként szolgálja ki a kezelőfelületet (mint a WinCC Unified): telefonról, tabletről vagy laptopról böngészővel éred el a helyi hálózaton, külön kijelző nélkül.',
        specs: [['Fut', 'a kiválasztott PLC-n (WiFi vagy Ethernet)'], ['Elérés', 'http://<gépnév>.local vagy IP-cím, böngészőből'], ['Képelemek', 'nyomógomb, lámpa, kijelző, beviteli mező, sáv, csúszka, szöveg, keret, képernyőváltó'], ['Felhasználók', 'max. 8, szerepkörrel (megfigyelő / kezelő / mérnök)'], ['Változók', 'max. 512, képernyőnként 128'], ['Frissítés', 'kb. 0,5 s']],
        limits: ['PLC-nként legfeljebb egy webes HMI, és csak annak a PLC-nek a változóit látja.', 'Frissítés kb. 0,5 s – gyors folyamathoz és biztonsági funkcióhoz (vészleállító!) nem való.', 'Írni csak M-memóriába és DB-be lehet; a kimeneteket a program kapcsolja.', 'Nincs titkosítás (https): csak helyi hálózatra, távoli eléréshez VPN; portot nyitni tilos.', 'Felhasználókat és WiFit csak USB-n lehet beállítani; felhasználó nélkül a HMI zárva.', 'Egyszerre legfeljebb 6 bejelentkezett kezelő.', 'Firmware 0.3.0 vagy újabb kell.'],
        hostLimits: (prof, cat) => (cat && cat.cores === 1 ? ['Ezen a CPU-n (1 mag) a WiFi a PLC-ciklussal osztozik: sok néző mellett nőhet a ciklusidő – a ciklusidő-felügyelet (max. ciklusidő) ezt jelzi.'] : []) },
    ],
  };
  const catalogPlc = (key) => DEVICE_CATALOG.plc.find((c) => c.key === key) || null;
  // a PLC katalógustétele (CPU-típusa): `device.cpu`, régi projektben a lapprofil
  const cpuOf = (dev) => (dev && dev.cpu && catalogPlc(dev.cpu) ? dev.cpu : dev ? dev.profile : null);
  const catalogOf = (dev) => catalogPlc(cpuOf(dev)) || catalogPlc(dev && dev.profile);
  // van-e RS485 (ipari kommunikáció) a CPU-n – a fejlesztőlapokon a szabad lábak miatt igen
  // (régi, CPU-típus nélküli PLC-nél nem tiltunk – a normalizeSolution beállítja a típust)
  const hasRs485 = (dev) => { if (!dev || !dev.cpu) return true; const c = catalogOf(dev); return !c || c.comm !== false; };
  // a „C” (ipari kommunikációs) párja: Táltos C6 → C6C, Táltos S3 → S3C
  const COMM_PAIR = { 'taltos-c6': 'taltos-c6c', 'taltos-s3': 'taltos-s3c' };
  // van-e vezetékes Ethernet-portja: a CPU-típusban, vagy nyers lapon W5500-as bővítőként
  const hasEth = (dev) => { const c = catalogOf(dev); return !!c && !!(c.eth || (c.raw && dev.w5500)); };
  // a W5500 SPI-lábai: nyers lapon a bővítőé, kész CPU-típusnál a katalógustételé (`ethPins`; az S3EC végleges kiosztásával kerül be)
  const ethPinsOf = (dev) => { const c = catalogOf(dev); return !c ? null : c.raw ? dev.w5500 || null : c.ethPins || null; };
  // él-e a vezetékes Ethernet a valódi lapon (fw 0.16.0)
  const ethOnDevice = (dev) => !!ethPinsOf(dev) && extFw('eth', dev);
  const isRaw = (dev) => !!(catalogOf(dev) || {}).raw;
  // a kommunikáció és a bővítők által használt lábak: GPIO → felirat (rtu: az RS485 akkor is él, ha a kézi Modbus ki van kapcsolva)
  function busPinsOf(dev, rtu) {
    const out = new Map(), m = dev.modbus, put = (g, t) => { if (g !== null && g !== undefined && g !== '' && +g >= 0) out.set(+g, t); };
    if ((m && m.enabled) || rtu) { const x = Object.assign(modbusDefaults(dev.profile), m || {}); put(x.tx, 'RS485 TX'); put(x.rx, 'RS485 RX'); put(x.de, 'RS485 DE'); }
    if ((dev.pins || []).some((p) => p.kind === 'AIX' || isMcp(p))) { const x = i2cPinsOf(dev); put(x.sda, 'I2C SDA'); put(x.scl, 'I2C SCL'); }
    if (dev.w5500 && isRaw(dev)) for (const [k, n] of ETH_LINES) put(dev.w5500[k], 'ETH ' + n);
    return out;
  }
  // a nyers lapon lévő bővítők: [{ t, adr, pins: [[felirat, gpio]], ch: csatornasorok }]
  function extsOf(dev, rtu) {
    const out = [], bus = [...busPinsOf(dev, rtu)], of = (pre) => bus.filter(([, t]) => t.startsWith(pre)).map(([g, t]) => [t.slice(pre.length), g]);
    if (of('RS485 ').length) out.push({ t: 'rs485', pins: of('RS485 '), ch: [] });
    if (dev.w5500) out.push({ t: 'eth', pins: of('ETH '), ch: [] });
    const group = (t, rows, adr) => { for (const a of [...new Set(rows.map(adr))].sort((x, y) => x - y)) out.push({ t, adr: a, pins: of('I2C '), ch: rows.filter((p) => adr(p) === a) }); };
    group('ai', dev.pins.filter((p) => p.kind === 'AIX'), (p) => (p.ads === undefined ? 0x48 : +p.ads));
    group('io', dev.pins.filter(isMcp), (p) => +p.mcp);
    for (const p of dev.pins) if (p.kind === 'PFAIL') out.push({ t: 'pfail', pins: [['', +p.gpio]], ch: [] });
    return out;
  }
  // milyen lábakat kap egy új bővítő; ha az ajánlott lábat már másik bővítő használja, az első szabad láb jön helyette
  // → { pins: { név: gpio }, clash: a lábkiosztás útban lévő sorai, full: nincs több hely }
  function extPlan(dev, t, rtu) {
    const rec = EXT_PINS[dev.profile], prof = PROFILES[dev.profile], bus = busPinsOf(dev, rtu), cur = extsOf(dev, rtu).filter((x) => x.t === t);
    if (!rec || !isRaw(dev) || !extOffered(t, dev) || cur.length >= (EXT_MODULES[t].max || 1)) return { pins: {}, clash: [], full: true };
    const own = new Set(dev.pins.filter((p) => p.kind !== 'AIX' && !isMcp(p)).map((p) => +p.gpio));
    let want = {};
    if (t === 'rs485') { const m = Object.assign(modbusDefaults(dev.profile), dev.modbus || {}); want = { tx: +m.tx, rx: +m.rx }; if (m.de !== null && m.de !== undefined && m.de !== '' && +m.de >= 0) want.de = +m.de; }
    else if (t === 'eth') want = Object.assign({}, rec.eth);
    else if (t === 'pfail') want = { pfail: rec.pfail };
    else if (![...bus.values()].some((x) => x.startsWith('I2C'))) want = Object.assign({}, dev.i2c && dev.i2c.sda !== undefined ? dev.i2c : rec.i2c);
    const taken = new Set(bus.keys()), out = {};
    for (const k of Object.keys(want)) {
      let g = +want[k];
      if (taken.has(g)) {
        const ok = (x) => !taken.has(x) && !Object.values(want).map(Number).includes(x) && !prof.reserved[x] && !prof.strapping.includes(x) && !(prof.bootNoise || {})[x] && !(prof.inputOnly || []).includes(x);
        g = prof.gpios.find((x) => ok(x) && !own.has(x)); if (g === undefined) g = prof.gpios.find(ok);
        if (g === undefined) return { pins: {}, clash: [], full: true };
      }
      out[k] = g; taken.add(g);
    }
    const use = new Set(Object.values(out));
    return { pins: out, clash: dev.pins.filter((p) => p.kind !== 'AIX' && !isMcp(p) && use.has(+p.gpio)), full: false };
  }
  const runAt = (used, n, size, from) => { for (let o = from || 0; o + n <= size; o++) { let ok = true; for (let b = o; b < o + n; b++) if (used.has(b)) { ok = false; break; } if (ok) return o; } return -1; };
  // az I/O-bővítő 16 csatornája a kiosztás szerint, az első szabad I- és Q-bájtoktól; null, ha nincs hely
  function mcpRows(sol, plc, adr, layout) {
    const u = usedIoBytes(sol, { id: plc.id, device: Object.assign({}, plc.device, { pins: plc.device.pins.filter((p) => +p.mcp !== adr) }) });
    const outs = layout === 'dq' ? [...Array(16).keys()] : layout === 'di' ? [7, 15] : [8, 9, 10, 11, 12, 13, 14, 15, 7];
    const ins = [...Array(16).keys()].filter((c) => !outs.includes(c)), nI = ins.length ? (layout === 'di' ? 2 : 1) : 0, nQ = Math.ceil(outs.length / 8);
    const i0 = nI ? runAt(u.I, nI, AREA_SIZE[AREA.I]) : 0, q0 = runAt(u.Q, nQ, AREA_SIZE[AREA.Q]);
    if (i0 < 0 || q0 < 0) return null;
    return ins.map((ch) => ({ addr: `%I${i0 + (ch >> 3)}.${ch & 7}`, kind: 'DI', mcp: adr, ch, invert: true, pullup: true, comment: '' }))
      .concat(outs.map((ch, k) => ({ addr: `%Q${q0 + (k >> 3)}.${k & 7}`, kind: 'DO', mcp: adr, ch, invert: false, pullup: false, comment: '' })));
  }
  // bővítő felvétele az ajánlott lábakra: az útban lévő lábkiosztás-sorok kikerülnek; hamis, ha nem fér el
  function addExt(sol, plc, t, layout) {
    const d = plc.device, rtu = rtuUsed(sol, plc), pl = extPlan(d, t, rtu);
    if (pl.full) return false;
    const free = (list) => list.find((a) => !extsOf(d, rtu).some((x) => x.t === t && x.adr === a));
    let rows = [];
    const rest = d.pins.filter((p) => !pl.clash.includes(p)), tmp = { id: plc.id, device: Object.assign({}, d, { pins: rest }) };
    if (t === 'ai') {
      const adr = free([0x48, 0x49, 0x4A, 0x4B]), at = (() => { const u = usedIoBytes(sol, tmp).I; for (let o = 2; o + 8 <= AREA_SIZE[AREA.I]; o += 2) if (runAt(u, 8, o + 8, o) === o) return o; return -1; })();
      if (at < 0) return false;
      rows = [0, 1, 2, 3].map((ch) => ({ addr: '%IW' + (at + ch * 2), kind: 'AIX', ads: adr, ch, gain: 100, offsetMv: 0, comment: '0–10 V' }));
    } else if (t === 'io') { rows = mcpRows(sol, tmp, free([0x20, 0x21, 0x22, 0x23, 0x24, 0x25, 0x26, 0x27]), layout || 'mix'); if (!rows) return false; }
    else if (t === 'pfail') rows = [{ addr: '', kind: 'PFAIL', gpio: pl.pins.pfail, invert: false, pullup: true, comment: 'Tápkimaradás-érzékelő' }];
    else if (t === 'eth') d.w5500 = pl.pins;
    else d.modbus = Object.assign(modbusDefaults(d.profile), d.modbus || {}, pl.pins, { enabled: true });
    if (pl.pins.sda !== undefined) d.i2c = { sda: pl.pins.sda, scl: pl.pins.scl };
    // az állapotjelző a lista végén marad
    const st = rest.filter((p) => p.kind === 'STATUS');
    d.pins = rest.filter((p) => p.kind !== 'STATUS').concat(rows, st);
    return true;
  }
  function removeExt(plc, t, adr) {
    const d = plc.device;
    if (t === 'rs485') { if (d.modbus) d.modbus.enabled = false; }
    else if (t === 'eth') { delete d.w5500; if (d.netIf) d.netIf.medium = 'wifi'; }
    else d.pins = d.pins.filter((p) => !(t === 'pfail' ? p.kind === 'PFAIL' : t === 'ai' ? p.kind === 'AIX' && (p.ads === undefined ? 0x48 : +p.ads) === adr : isMcp(p) && +p.mcp === adr));
  }
  // csak a nyers lapon létező bővítők kivétele (CPU-típus váltásakor ugyanazon a lapon)
  function dropRawExts(dev) { delete dev.w5500; dev.pins = dev.pins.filter((p) => !isMcp(p)); if (dev.netIf && !hasEth(dev)) dev.netIf.medium = 'wifi'; }
  // „Alapértelmezett kiosztás”: a CPU-típusé; nyers lapon a bővítők megmaradnak, a lábaik kimaradnak az alapkiosztásból
  function defaultPins(dev, rtu) {
    const c = catalogOf(dev), def = c && c.profile === dev.profile ? catalogPins(c) : cloneTree((PROFILES[dev.profile] || PROFILES['esp32c6-supermini']).pins);
    if (!isRaw(dev)) return def;
    const ext = cloneTree(dev.pins.filter((p) => p.kind === 'AIX' || p.kind === 'PFAIL' || isMcp(p))), bus = busPinsOf(dev, rtu);
    for (const p of ext) if (p.kind === 'PFAIL') bus.set(+p.gpio, 'PFAIL');
    const rest = def.filter((p) => !bus.has(+p.gpio)), addrs = new Set(ext.map((p) => p.addr).filter(Boolean));
    return rest.filter((p) => p.kind !== 'STATUS' && !addrs.has(p.addr)).concat(ext, rest.filter((p) => p.kind === 'STATUS'));
  }
  // a CPU-típus (hordozólap) tápkimaradás-érzékelő lába – opcionális (0.5.3): nincs az alapkiosztásban, az Eszközkonfigurációban kapcsolható be
  function pfailPinOf(dev) { const c = catalogOf(dev); return c && c.pfail && c.profile === (dev && dev.profile) ? cloneTree(c.pfail) : null; }
  // A CPU-típus egy korábbi alapértelmezett bemeneti sorrendjét használja-e (pl. C6C a 0.6.9 előtt: a nyákon fordított sorrend).
  // Csak felismerés: a projektet nem írjuk át magától (a címek jelentése nem változhat csendben) – a UI felajánlja az átállást.
  function pinsOutdated(dev) {
    const c = catalogOf(dev);
    if (!c || !c.oldDi || !dev || c.profile !== dev.profile || !Array.isArray(dev.pins)) return false;
    const di = dev.pins.filter((x) => x.kind === 'DI');
    const at = (i) => di.find((x) => normBitAddr(x.addr) === '%I' + (i >> 3) + '.' + (i & 7));
    return c.oldDi.some((o) => di.length === o.length && o.every((g, i) => { const x = at(i); return x && +x.gpio === g; }));
  }
  // a katalógustétel alapértelmezett lábkiosztása (a „C” változatnál az RS485 lábai nélkül)
  function catalogPins(c) { const prof = PROFILES[c.profile] || PROFILES['esp32c6-supermini']; return cloneTree(c.pins ? c.pins(prof) : prof.pins); }

  // ------------------------------------------------------------------
  // Terepi eszközök (Modbus RTU) és eszközleírók (.tdd) – a GSD-fájlok mintájára, saját, egyszerű JSON-formátum.
  // A leíró megmondja, mit tud az eszköz (adatpontok, regiszterek, alap kommunikáció); a hálózati nézetben a PLC
  // RS485-portjára kötött eszközből a Studio a fordításkor Modbus-tételeket készít (plcContext → compileProject).
  // ------------------------------------------------------------------
  const TDD_FORMAT = 'taltosplc-device';
  const TDD_TYPES = { Int: 1, Word: 1, DInt: 2, DWord: 2, Real: 2 };   // adattípus → regiszterek száma
  const TDD_FUNCS = { 3: '03 – tartóregiszter (olvasás)', 4: '04 – bemeneti regiszter (olvasás)', 6: '06 – tartóregiszter (írás)' };
  const TDD_CATEGORIES = ['Érzékelők', 'Távadók', 'Mérőműszerek', 'Relé- és I/O-modulok', 'Hajtások', 'Egyéb'];
  // ---- Szimulációs klímavezérlők (0.21.0) ----
  // Kitalált eszközök a Táltos Gyár tanműhelyéhez: teljesítményszabályzós fűtés, párásítás és szellőztetés. A vezérlő külön
  // 24 V-ot és engedélyező jelet kap, a teljesítményt a busz (RS485 vagy Ethernet) állítja. Ugyanez a modell fut a Studio
  // szimulátorában (ha nincs rákapcsolva a Gyár) és a Gyakorlófalon.
  // Regiszterek: 04/0 állapotszó (S7-bájtsorrend: a magas bájt k. bitje = SIM_DEV_BITS[k]), 04/1 pillanatnyi teljesítmény,
  // 03, 06, 16 / 0 alapjel. Ha WD ideig nem jön írás, az alapjel 0-ra esik (a PLC STOP-ban nem ír).
  const SIM_DEV_BITS = ['Kesz', 'Uzem', 'Engedely', 'Hiba', 'Idotullepes'], SIM_DEV_WD = 3;
  const SIM_DEVS = {
    'taltos-sim-futes': { kind: 'heat', model: 'SIM-F', fb: 'SIMF_Futes', label: 'Fűtésvezérlő', unit: 'W', rated: 3000, min: 1000, max: 6000, step: 500, slave: 11, ip: '192.168.0.11', what: 'Olajradiátort táplál, 0-tól a névleges teljesítményig fokozatmentesen.' },
    'taltos-sim-para': { kind: 'mist', model: 'SIM-P', fb: 'SIMP_Parasitas', label: 'Párásításvezérlő', unit: 'g/h', rated: 2000, min: 500, max: 3000, step: 250, slave: 12, ip: '192.168.0.12', what: 'Ultrahangos párásítót táplál, a kiadott pára mennyisége állítható.' },
    'taltos-sim-szell': { kind: 'vent', model: 'SIM-V', fb: 'SIMV_Szellozes', label: 'Szellőztetésvezérlő', unit: 'm³/h', rated: 800, min: 200, max: 1500, step: 100, slave: 13, ip: '192.168.0.13', what: 'Fali ventilátor fordulatszámát állítja, a légáram az alapjellel arányos.' },
    // távoli I/O-állomás (0.31.0): 16 be- és 16 kimenet; a kimeneteket külön terhelési táp (2L+) látja el
    'taltos-sim-io': { kind: 'io', model: 'SIM-IO', fb: 'SIMIO_Allomas', label: 'Távoli I/O', unit: '', rated: 16, slave: 21, ip: '192.168.0.21', what: '16 digitális bemenetet és 16 digitális kimenetet ad a PLC-nek a gép mellett, egyetlen busz- vagy hálózati kábelen.' },
  };
  const SIM_IO_BITS = ['Kesz', 'Uzem', 'Terheles_tap', 'Zarlat', 'Idotullepes'], count16 = (p) => Array.from({ length: 16 }, (_, k) => p + k);
  // S7-bájtsorrend: a magas bájt k. bitje a k. csatorna, az alacsonyé a (8 + k).
  const swap16 = (v) => (v & 0xFF) << 8 | v >> 8 & 0xFF;
  const SIM_DEV_CAT = 'Szimulációs eszközök';
  // ---- Távoli I/O-állomás beállításai (Studio 0.32.0; ipari minta: az állomás tulajdonságai a hardverkonfigurációban) ----
  // Bármely eszköz, amelynek a leírójában `station: { di, dq }` áll. A beállítások (dev.station) a PLC-be töltött hardverkonfigurációval
  // mennek ('STN1' függelék), és kapcsolatfelvételkor a PLC adja át őket az állomásnak: FC16, 256. regisztertől 8 szó:
  // 256 felügyeleti idő (ms), 257 diagnosztika (bit0 terhelési táp, bit1 zárlat), 258–261 bemeneti késleltetés (csatornánként 4 bit),
  // 262–263 STOP-reakció (kimenetenként 2 bit). A PLC STOP-ját az 1. regiszterbe írt 0 jelzi.
  // Etherneten a PLC az eszköznév (dev.host) alapján találja meg, és ő adja az IP-címét is; dev.phys = a szimulált valódi állomás (MAC, benne tárolt név).
  const ST_DELAYS = [0, 0.05, 0.1, 0.4, 0.8, 1.6, 3.2, 12.8, 20], ST_DELAY_DEF = 6, ST_REG = 256, ST_WD_MIN = 500;
  const ST_STOP = ['Kikapcsolás', 'Utolsó érték tartása', 'Helyettesítő érték: 1'];
  const ST_DIAG = ['Nincs terhelési táp (2L+)', 'Zárlat a kimeneten'];
  function stationOf(dev) {
    const c = (dev && dev.station) || {}, list = (a, def, max) => Array.from({ length: 16 }, (_, k) => { const v = Array.isArray(a) ? a[k] : undefined; return Number.isInteger(v) && v >= 0 && v <= max ? v : def; });
    return { delay: list(c.delay, ST_DELAY_DEF, ST_DELAYS.length - 1), stop: list(c.stop, 0, 2), diag: [!!(c.diag && c.diag[0]), !!(c.diag && c.diag[1])], miss: Math.max(1, Math.min(255, Math.round(+c.miss) || 3)) };
  }
  // felügyeleti idő: a frissítési idő egész számú többszöröse; a szimuláció üteme miatt legalább fél másodperc
  const stationWdMs = (dev) => Math.max(ST_WD_MIN, Math.min(60000, (+dev.periodMs || 50) * stationOf(dev).miss));
  function stationPdu(dev) {
    const c = stationOf(dev), w = [stationWdMs(dev), (c.diag[0] ? 1 : 0) | (c.diag[1] ? 2 : 0), 0, 0, 0, 0, 0, 0];
    c.delay.forEach((v, k) => { w[2 + (k >> 2)] |= v << 4 * (k & 3); }); c.stop.forEach((v, k) => { w[6 + (k >> 3)] |= v << 2 * (k & 7); });
    return [16, ST_REG >> 8, ST_REG & 255, 0, 8, 16].concat(w.flatMap((v) => [v >> 8 & 255, v & 255]));
  }
  // a vezérlő teendője egy elért állomással: beállítások átadása (ha még nem ezeket kapta), STOP jelzése
  function stationPrep(sim, st, run) {
    if (!sim || !sim.power || !st) return;
    if (sim.parKey !== st.pdu.join()) simDevPdu(sim, st.pdu);
    if (!run) simDevPdu(sim, [6, 0, 1, 0, 0]);
    sim.ip = st.ip || '';
  }
  // eszköznév az eszköz nevéből (kisbetű, szám, kötőjel), és a szimulált állomás MAC-címe az azonosítójából
  const stationNameFor = (name) => hostNameFor(name).replace(/^taltos-(?=.)/, '');
  function macOf(id) { let x = 2166136261; for (const c of String(id)) { x ^= c.charCodeAt(0); x = Math.imul(x, 16777619) >>> 0; } return '02:54:49:' + [16, 8, 0].map((k) => (x >>> k & 255).toString(16).padStart(2, '0')).join(':').toUpperCase(); }
  // ---- A leírókkal szállított funkcióblokkok (Studio 0.23.0): nyitott, létrában megírt, tanulmányozható FB-k ----
  // Mindegyik a hardverazonosítót (LADDR) kéri, és a DPRD_DAT / DPWR_DAT utasítással cserél adatot az eszközzel.
  const lC = (op, k) => ({ t: 'C', k: k || 'NO', op }), lO = (op, k) => ({ t: 'O', k: k || '=', op }), lP = (...bs) => ({ t: 'P', branches: bs.map((items) => ({ t: 'S', items })) });
  const lB = (k, pins, dt, dt2) => ({ t: 'B', k, dt: dt || BOX[k].dt || '', dt2: dt2 || BOX[k].dt2 || '', inst: '', pins });
  const lN = (title, comment, ...items) => ({ title, comment, label: '', root: { t: 'S', items } });
  const lV = (name, type, comment, x) => Object.assign({ name, type, comment }, x);
  const DP_DIAG = 'Az utolsó adatcsere hibakódja (0 = nincs hiba)';
  // Allapot és DiagId számítása: olvasási hiba 16#8600, írási hiba 16#8601, az eszköz saját jelzései
  function dpStatusNets(wr, extra) {
    const never = lB('CMP_NE', { IN1: '#RetBe', IN2: '16#80C0' }, 'Word');   // 80C0: az eszköz még nem küldött adatot (indulás)
    return [
      lN('Állapotkód', 'Alapállapot: 16#7002 (nincs hiba). A későbbi hálózatok felülírják, a súlyosabb kerül legalulra.', lB('MOVE', { IN: '16#7002', OUT1: '#Allapot' }, 'Word'), lB('MOVE', { IN: '0', OUT1: '#DiagId' }, 'Word')),
    ].concat(extra, wr ? [
      lN('Írási hiba', 'A kimeneti adatok nem jutottak el az eszközhöz.', lB('CMP_NE', { IN1: '#RetKi', IN2: '0' }, 'Word'), lB('MOVE', { IN: '16#8601', OUT1: '#Allapot' }, 'Word'), lB('MOVE', { IN: '#RetKi', OUT1: '#DiagId' }, 'Word')),
    ] : [], [
      lN('Olvasási hiba', 'A 16#80C0 csak azt jelenti, hogy az első válasz még nem érkezett meg, ezért nem számít hibának.', lC('#KommRendben', 'NC'), lB('MOVE', { IN: '#RetBe', OUT1: '#DiagId' }, 'Word'), never, lB('MOVE', { IN: '16#8600', OUT1: '#Allapot' }, 'Word')),
    ]);
  }
  function simDevBlock(k) {
    const what = k.label.toLowerCase();
    return {
      name: k.fb, type: 'FB', version: '1.0', lang: 'LAD', title: `${k.model} ${what} kezelése`,
      comment: `A(z) ${k.model} vezérlése százalékos alapjellel. LADDR: az eszköz hardverazonosítója (rendszerállandó). Minden ciklusban hívd meg, eszközönként saját példánnyal.`,
      iface: {
        Input: [lV('LADDR', 'HW_IO', 'Az eszköz hardverazonosítója, pl. "' + k.model.replace('-', '_') + '_1~IO"'), lV('Enged', 'Bool', '1 = az eszköz működhet, 0 = az alapjel 0'),
          lV('Alapjel', 'Real', 'Alapjel a névleges érték százalékában (0…100 %)', { default: '0.0' }), lV('Nevleges', 'Real', `100 %-hoz tartozó érték [${k.unit}]`, { default: k.rated + '.0' })],
        Output: [lV('Kesz', 'Bool', 'Az eszköz üzemkész (van táp, nincs hiba)'), lV('Uzem', 'Bool', 'Az eszköz éppen dolgozik'), lV('Tiltva', 'Bool', 'Hiányzik az engedélyező jel (EN bemenet)'),
          lV('Teljesitmeny', 'Real', `Pillanatnyi teljesítmény [${k.unit}]`), lV('Hiba', 'Bool', 'Kommunikációs hiba vagy az eszköz hibája'),
          lV('Allapot', 'Word', '16#7002 nincs hiba, 16#8401 eszközhiba, 16#8402 tiltva, 16#8600 olvasási, 16#8601 írási hiba'), lV('DiagId', 'Word', DP_DIAG)],
        InOut: [],
        Static: [lV('Be', 'Struct', 'Az eszköz bemeneti adatai (állapotszó + teljesítmény)', { members: SIM_DEV_BITS.map((n) => lV(n, 'Bool', '')).concat([lV('Teljesitmeny', 'Int', k.unit)]) }),
          lV('Ki', 'Struct', 'Az eszköz kimeneti adata', { members: [lV('Alapjel', 'Int', k.unit)] }), lV('RetBe', 'Word', 'DPRD_DAT visszatérési értéke'), lV('RetKi', 'Word', 'DPWR_DAT visszatérési értéke'),
          lV('KommRendben', 'Bool', 'Az utolsó olvasás sikeres'), lV('Szazalek', 'Real', 'Az alapjel 0…100 % közé határolva'), lV('Ertek', 'Real', `Az alapjel ${k.unit}-ban`)],
        Temp: [],
      },
      networks: [
        lN('Bemeneti adatok olvasása', 'A teljes bemeneti adat egyszerre, konzisztensen kerül a #Be struktúrába.', lB('DPRD_DAT', { LADDR: '#LADDR', RET_VAL: '#RetBe', RECORD: '#Be' })),
        lN('Kommunikáció rendben', '', lB('CMP_EQ', { IN1: '#RetBe', IN2: '0' }, 'Word'), lO('#KommRendben')),
        lN('Alapállapot: nincs alapjel', 'Ha az engedélyezés vagy a kommunikáció hiányzik, ez a 0 megy ki.', lB('MOVE', { IN: '0', OUT1: '#Ki.Alapjel' }, 'Int')),
        lN('Alapjel átszámítása', `Százalékból ${k.unit}: határolás, szorzás a névleges értékkel, kerekítés.`, lC('#Enged'), lC('#KommRendben'),
          lB('LIMIT', { MN: '0.0', IN: '#Alapjel', MX: '100.0', OUT: '#Szazalek' }, 'Real'), Object.assign(lB('CALCULATE', { IN1: '#Szazalek', IN2: '#Nevleges', OUT: '#Ertek' }, 'Real'), { n: 2, expr: 'IN1 * IN2 / 100.0' }), lB('ROUND', { IN: '#Ertek', OUT: '#Ki.Alapjel' }, 'Real', 'Int')),
        lN('Kimeneti adatok írása', '', lB('DPWR_DAT', { LADDR: '#LADDR', RECORD: '#Ki', RET_VAL: '#RetKi' })),
        lN('Üzemkész', '', lC('#KommRendben'), lC('#Be.Kesz'), lO('#Kesz')),
        lN('Üzemel', '', lC('#KommRendben'), lC('#Be.Uzem'), lO('#Uzem')),
        lN('Tiltva', 'Az eszköz EN bemenetén nincs jel, ezért az alapjelet nem hajtja végre.', lC('#KommRendben'), lC('#Be.Engedely', 'NC'), lO('#Tiltva')),
        lN('Pillanatnyi teljesítmény', '', lC('#KommRendben'), lB('CONV', { IN: '#Be.Teljesitmeny', OUT: '#Teljesitmeny' }, 'Int', 'Real')),
        lN('Teljesítmény kapcsolat nélkül', '', lC('#KommRendben', 'NC'), lB('MOVE', { IN: '0.0', OUT1: '#Teljesitmeny' }, 'Real')),
      ].concat(dpStatusNets(true, [
        lN('Tiltott állapot', '', lC('#Tiltva'), lB('MOVE', { IN: '16#8402', OUT1: '#Allapot' }, 'Word')),
        lN('Eszközhiba', '', lC('#KommRendben'), lC('#Be.Hiba'), lB('MOVE', { IN: '16#8401', OUT1: '#Allapot' }, 'Word')),
      ]), [
        lN('Hibajelzés', 'A tiltás nem hiba.', lB('CMP_NE', { IN1: '#Allapot', IN2: '16#7002' }, 'Word'), lB('CMP_NE', { IN1: '#Allapot', IN2: '16#8402' }, 'Word'), lO('#Hiba')),
      ]),
    };
  }
  function simIoBlock(k) {
    return {
      name: k.fb, type: 'FB', version: '1.0', lang: 'LAD', title: `${k.model} távoli I/O kezelése`,
      comment: 'A SIM-IO állomás teljes be- és kimeneti képe egy-egy szóban, hibajelzéssel. LADDR: az eszköz hardverazonosítója (rendszerállandó). Minden ciklusban hívd meg, eszközönként saját példánnyal. Ha ezt használod, a kimeneteket ne írd közvetlenül is a %Q-címükön.',
      iface: {
        Input: [lV('LADDR', 'HW_IO', 'Az eszköz hardverazonosítója, pl. "SIM_IO_1~IO"'), lV('Enged', 'Bool', '1 = a kimenetek követik a Kimenetek szót, 0 = minden kimenet 0'), lV('Kimenetek', 'Word', 'A 16 kimenet kívánt állapota (S7-bájtsorrend: 16#0100 = DQ0)')],
        Output: [lV('Bemenetek', 'Word', 'A 16 bemenet állapota (S7-bájtsorrend: 16#0100 = DI0); hibánál 0'), lV('Kesz', 'Bool', 'Az állomás üzemkész'), lV('Terheles_tap', 'Bool', 'A kimenetek terhelési tápja (2L+) megvan'),
          lV('Hiba', 'Bool', 'Kommunikációs hiba vagy az állomás hibája'), lV('Allapot', 'Word', '16#7002 nincs hiba, 16#8401 zárlat egy kimeneten, 16#8402 nincs terhelési táp, 16#8600 olvasási, 16#8601 írási hiba'), lV('DiagId', 'Word', DP_DIAG)],
        InOut: [],
        Static: [lV('Be', 'Struct', 'Az állomás bemeneti adatai (állapotszó + bemenetek)', { members: SIM_IO_BITS.map((n) => lV(n, 'Bool', '')).concat([lV('DI', 'Word', '')]) }), lV('Ki', 'Struct', 'Az állomás kimeneti adata', { members: [lV('DQ', 'Word', '')] }),
          lV('RetBe', 'Word', 'DPRD_DAT visszatérési értéke'), lV('RetKi', 'Word', 'DPWR_DAT visszatérési értéke'), lV('KommRendben', 'Bool', 'Az utolsó olvasás sikeres')],
        Temp: [],
      },
      networks: [
        lN('Bemeneti adatok olvasása', '', lB('DPRD_DAT', { LADDR: '#LADDR', RET_VAL: '#RetBe', RECORD: '#Be' })),
        lN('Kommunikáció rendben', '', lB('CMP_EQ', { IN1: '#RetBe', IN2: '0' }, 'Word'), lO('#KommRendben')),
        lN('Bemenetek hiba esetén', 'Kapcsolat nélkül a bemenetek 0-k: egy régi 1-es érték nem tarthat mozgásban semmit.', lB('MOVE', { IN: '16#0', OUT1: '#Bemenetek' }, 'Word')),
        lN('Bemenetek', '', lC('#KommRendben'), lB('MOVE', { IN: '#Be.DI', OUT1: '#Bemenetek' }, 'Word')),
        lN('Kimenetek alapállapota', '', lB('MOVE', { IN: '16#0', OUT1: '#Ki.DQ' }, 'Word')),
        lN('Kimenetek', '', lC('#Enged'), lC('#KommRendben'), lB('MOVE', { IN: '#Kimenetek', OUT1: '#Ki.DQ' }, 'Word')),
        lN('Kimeneti adatok írása', '', lB('DPWR_DAT', { LADDR: '#LADDR', RECORD: '#Ki', RET_VAL: '#RetKi' })),
        lN('Üzemkész', '', lC('#KommRendben'), lC('#Be.Kesz'), lO('#Kesz')),
        lN('Terhelési táp', '', lC('#KommRendben'), lC('#Be.Terheles_tap'), lO('#Terheles_tap')),
      ].concat(dpStatusNets(true, [
        lN('Nincs terhelési táp', 'A bemenetek ilyenkor is élnek, a kimenetek viszont nem adnak feszültséget.', lC('#KommRendben'), lC('#Be.Terheles_tap', 'NC'), lB('MOVE', { IN: '16#8402', OUT1: '#Allapot' }, 'Word')),
        lN('Zárlat', '', lC('#KommRendben'), lC('#Be.Zarlat'), lB('MOVE', { IN: '16#8401', OUT1: '#Allapot' }, 'Word')),
      ]), [lN('Hibajelzés', '', lB('CMP_NE', { IN1: '#Allapot', IN2: '16#7002' }, 'Word'), lO('#Hiba'))]),
    };
  }
  function simIoTdd(id, k) {
    return {
      format: TDD_FORMAT, version: 1, id, vendor: 'Táltos szimuláció', model: k.model, name: `${k.model} távoli I/O-állomás`, category: 'Relé- és I/O-modulok', builtin: true, sim: k.kind,
      desc: `${k.what} A Studio szimulátorában önmagában is válaszol, a Táltos Gyárban pedig a Gyakorlófalra vagy a Mester mód szekrényeibe szerelheted. Saját 24 V-os tápot kér, a kimenetei pedig külön terhelési tápot (2L+).`,
      specs: [['Digitális bemenetek', '16 × 24 V (DI0…DI15)'], ['Digitális kimenetek', '16 × 24 V (DQ0…DQ15), a 2L+-ról kapcsolnak, zárlatra letiltanak'], ['M12-es kivitel', '4 aljzat bemenetnek (DI0…DI7), 4 aljzat kimenetnek (DQ0…DQ7), a táp egy tápkábelen'], ['Kommunikáció', 'RS485 (Modbus RTU) vagy Ethernet (Modbus TCP, 502-es port)'], ['Felügyeleti idő', 'a frissítési idő többszöröse, a Studióban állítható'], ['Beállítások', 'bemeneti késleltetés és STOP-reakció csatornánként, diagnosztika; a PLC adja át induláskor'], ['Gyári állapot', `RS485: ${k.slave}. cím, 9600 baud, 8N1; Etherneten nincs eszközneve`]],
      iface: { type: 'modbus-rtu', slave: k.slave, baud: 9600, format: '8N1', bauds: [9600, 19200, 38400], responseMs: 20, pollMs: 50, tcp: true, ip: k.ip },
      points: [
        { name: 'Allapotszo', label: 'Állapotszó', fc: 4, reg: 0, type: 'Word', scale: 1, unit: '', bits: SIM_IO_BITS.slice(), comment: 'Kesz: van táp, nincs hiba; Uzem: van bekapcsolt kimenet; Terheles_tap: a 2L+ él; Zarlat: egy kimenet zárlatos; Idotullepes: nem jött időben kimeneti adat' },
        { name: 'DI', label: 'Digitális bemenetek DI0…DI15', fc: 4, reg: 1, type: 'Word', scale: 1, unit: '', bits: count16('DI'), comment: 'S7-bájtsorrend: %In.0 = DI0 … %In+1.7 = DI15' },
        { name: 'DQ', label: 'Digitális kimenetek DQ0…DQ15', fc: 6, reg: 0, type: 'Word', scale: 1, unit: '', bits: count16('DQ'), comment: 'S7-bájtsorrend: %Qn.0 = DQ0 … %Qn+1.7 = DQ15' },
      ],
      config: {}, station: { di: 16, dq: 16 },
      blocks: [simIoBlock(k)],
    };
  }
  function xymdBlock() {
    const val = (n, u) => lN(n === 'Homerseklet' ? 'Hőmérséklet' : 'Páratartalom', `Tizedes pontosságú egész → ${u}. Hiba esetén az utolsó jó érték marad.`, lC('#Ervenyes'), lB('CONV', { IN: '#Be.' + n, OUT: '#' + n }, 'Int', 'Real'), lB('MUL', { IN1: '#' + n, IN2: '0.1', OUT: '#' + n }, 'Real'));
    return {
      name: 'XYMD02_Homero', type: 'FB', version: '1.0', lang: 'LAD', title: 'XY-MD02 mért értékei',
      comment: 'Az XY-MD02 hőmérséklete és páratartalma valós értékként, hibajelzéssel. LADDR: az eszköz hardverazonosítója (rendszerállandó).',
      iface: {
        Input: [lV('LADDR', 'HW_IO', 'Az eszköz hardverazonosítója, pl. "XY_MD02_1~IO"')],
        Output: [lV('Homerseklet', 'Real', 'Hőmérséklet [°C]'), lV('Paratartalom', 'Real', 'Páratartalom [%RH]'), lV('Ervenyes', 'Bool', 'Az értékek frissek'), lV('Hiba', 'Bool', 'Kommunikációs hiba'),
          lV('Allapot', 'Word', '16#7002 nincs hiba, 16#8600 olvasási hiba'), lV('DiagId', 'Word', DP_DIAG)],
        InOut: [], Static: [lV('Be', 'Struct', 'Az eszköz bemeneti adatai', { members: [lV('Homerseklet', 'Int', '0,1 °C'), lV('Paratartalom', 'Int', '0,1 %RH')] }), lV('RetBe', 'Word', 'DPRD_DAT visszatérési értéke'), lV('KommRendben', 'Bool', 'Az utolsó olvasás sikeres')], Temp: [],
      },
      networks: [
        lN('Bemeneti adatok olvasása', '', lB('DPRD_DAT', { LADDR: '#LADDR', RET_VAL: '#RetBe', RECORD: '#Be' })),
        lN('Érvényes adat', '', lB('CMP_EQ', { IN1: '#RetBe', IN2: '0' }, 'Word'), lO('#KommRendben'), lO('#Ervenyes')),
        val('Homerseklet', '°C'), val('Paratartalom', '%RH'),
      ].concat(dpStatusNets(false, []), [lN('Hibajelzés', '', lB('CMP_NE', { IN1: '#Allapot', IN2: '16#7002' }, 'Word'), lO('#Hiba'))]),
    };
  }
  function simTdds() {
    return Object.entries(SIM_DEVS).map(([id, k]) => (k.kind === 'io' ? simIoTdd(id, k) : {
      format: TDD_FORMAT, version: 1, id, vendor: 'Táltos szimuláció', model: k.model, name: `${k.model} ${k.label.toLowerCase()}`, category: SIM_DEV_CAT, builtin: true, sim: k.kind,
      desc: `${k.what} A Studio szimulátorában önmagában is válaszol, a Táltos Gyár Gyakorlófalán pedig a szoba klímáját állítja. Külön 24 V-os tápot és engedélyező jelet kér.`,
      specs: [['Alapjel', `0…${k.rated} ${k.unit} (a névleges érték a falon ${k.min}…${k.max} ${k.unit} között állítható)`], ['Kommunikáció', 'RS485 (Modbus RTU) vagy Ethernet (Modbus TCP, 502-es port)'], ['Felügyeleti idő', `${SIM_DEV_WD} s írás nélkül a teljesítmény 0`], ['Bekötés a falon', 'L+, M: táp, EN: engedélyező jel (24 V)'], ['Gyári beállítás', `cím ${k.slave}, 9600 baud, 8N1; IP ${k.ip}`]],
      iface: { type: 'modbus-rtu', slave: k.slave, baud: 9600, format: '8N1', bauds: [9600, 19200, 38400], responseMs: 20, pollMs: 200, tcp: true, ip: k.ip },
      points: [
        { name: 'Allapotszo', label: 'Állapotszó', fc: 4, reg: 0, type: 'Word', scale: 1, unit: '', bits: SIM_DEV_BITS.slice(), comment: 'Kesz: van táp, nincs hiba; Uzem: kimenet aktív; Engedely: az EN jel él; Hiba: túlmelegedés; Idotullepes: nem jött időben alapjel' },
        { name: 'Teljesitmeny', label: 'Pillanatnyi teljesítmény', fc: 4, reg: 1, type: 'Int', scale: 1, unit: k.unit, comment: '' },
        { name: 'Alapjel', label: 'Teljesítmény-alapjel', fc: 6, reg: 0, type: 'Int', scale: 1, unit: k.unit, comment: `0…${k.rated}, 0 = kikapcsolva` },
      ],
      config: {},
      blocks: [simDevBlock(k)],
    }));
  }
  function simDevice(id, rated) { const k = SIM_DEVS[id]; return k ? { id, kind: k.kind, unit: k.unit, rated: +rated || k.rated, set: 0, out: 0, age: Infinity, power: false, en: false, trip: false, late: false, di: 0, short: 0, stop: false, par: null, parKey: '', acc: new Float64Array(16), ip: '' } : null; }
  // inp: { power (van táp), en (engedélyező jel), local (helyi mód: névleges teljesítmény, busz nélkül), hot (túl meleg), cool (visszahűlt) }
  function simDevStep(d, dt, inp) {
    d.power = !!inp.power; d.en = d.power && !!inp.en;
    if (!d.power) { d.set = 0; d.out = 0; d.age = Infinity; d.late = false; d.di = 0; d.short = 0; d.stop = false; d.par = null; d.parKey = ''; d.ip = ''; if (d.acc) d.acc.fill(0); return d; }
    if (d.kind === 'io') {   // di / set / out / short: a k. bit a k. csatorna; en = terhelési táp
      const df = (d.di ^ (inp.di | 0)) & 0xFFFF;
      for (let k = 0; k < 16; k++) if (df >> k & 1) { d.acc[k] += dt * 1000; if (d.acc[k] >= ST_DELAYS[d.par ? d.par.delay[k] : ST_DELAY_DEF]) { d.di ^= 1 << k; d.acc[k] = 0; } } else d.acc[k] = 0;
      d.short = inp.short === true ? 1 : inp.short | 0; d.trip = !!d.short; d.age += dt; d.late = d.age > (d.par ? d.par.wd / 1000 : SIM_DEV_WD);
      // a vezérlő STOP-ban van vagy elhallgatott: kimenetenként a beállított reakció (0 kikapcsol, 1 tartja, 2 helyettesítő 1)
      if (d.late || d.stop) { let v = 0; for (let k = 0; k < 16; k++) { const r = d.par ? d.par.stop[k] : 0; if (r === 2 || (r === 1 && d.set >> k & 1)) v |= 1 << k; } d.set = v; }
      d.out = d.en ? d.set : 0; return d;
    }
    if (inp.hot) d.trip = true; else if (inp.cool) d.trip = false;
    d.age += dt; d.late = !inp.local && d.age > SIM_DEV_WD; if (d.late) d.set = 0;
    const want = d.en && !d.trip ? (inp.local ? d.rated : Math.min(d.set, d.rated)) : 0, max = d.rated * dt / 2;
    d.out = d.en && !d.trip ? d.out + Math.max(-max, Math.min(max, want - d.out)) : 0;
    return d;
  }
  // Modbus-kérés (PDU) → válasz, mint az mbServe; null = nem válaszol (nincs táp)
  function simDevPdu(d, pdu) {
    if (!d || !d.power) return null;
    const fc = pdu[0], reg = pdu[1] << 8 | pdu[2], n = pdu[3] << 8 | pdu[4], ex = (c) => [fc | 0x80, c];
    if (fc === 3 || fc === 4) {
      const bits = [!d.trip, d.out >= 0.5, d.en, d.trip, d.late].reduce((a, b, k) => a | (b ? 1 << k : 0), 0), io = d.kind === 'io', regs = fc === 4 ? (io ? [bits << 8, swap16(d.di), swap16(d.short)] : [bits << 8, Math.round(d.out)]) : io ? [swap16(d.set), d.stop ? 0 : 1] : [d.set];
      if (n < 1 || reg + n > regs.length) return ex(2);
      return [fc, n * 2].concat(regs.slice(reg, reg + n).flatMap((v) => [v >> 8 & 0xFF, v & 0xFF]));
    }
    if (fc !== 6 && fc !== 16) return ex(1);
    if (d.kind === 'io' && fc === 16 && reg === ST_REG) {
      if (n !== 8 || pdu.length < 22) return ex(2);
      const w = Array.from({ length: 8 }, (_, i) => pdu[6 + 2 * i] << 8 | pdu[7 + 2 * i]), delay = Array.from({ length: 16 }, (_, k) => w[2 + (k >> 2)] >> 4 * (k & 3) & 15), stop = Array.from({ length: 16 }, (_, k) => w[6 + (k >> 3)] >> 2 * (k & 7) & 3);
      if (w[0] < 100 || delay.some((v) => v >= ST_DELAYS.length) || stop.some((v) => v > 2)) return ex(3);
      d.par = { wd: w[0], diag: [!!(w[1] & 1), !!(w[1] & 2)], delay, stop }; d.parKey = pdu.join(); d.age = 0; d.late = false; return pdu.slice(0, 5);
    }
    if (d.kind === 'io' && fc === 6 && reg === 1) { d.stop = !n; d.age = 0; d.late = false; return pdu.slice(0, 5); }
    if (reg !== 0 || (fc === 16 && n !== 1)) return ex(2);
    const v = fc === 6 ? n : pdu[6] << 8 | pdu[7];
    if (d.kind !== 'io' && v > 0x7FFF) return ex(3);
    d.set = d.kind === 'io' ? swap16(v) : v; d.age = 0; d.late = false; d.stop = false;
    return pdu.slice(0, 5);
  }

  const BUILTIN_TDD = [{
    format: TDD_FORMAT, version: 1, id: 'xy-md02', vendor: 'XY (no-name)', model: 'XY-MD02', name: 'XY-MD02 hőmérséklet- és páratartalom-távadó',
    category: 'Érzékelők', builtin: true,
    desc: 'SHT20 alapú hőmérséklet- és páratartalom-távadó RS485-ös (Modbus RTU) kimenettel, DIN-sínre. A mért értékek tizedes pontosságú egész számok (235 = 23,5 °C).',
    specs: [['Tápfeszültség', '5–30 V DC (24 V-ról is)'], ['Hőmérséklet', '−40…60 °C, ±0,5 °C, 0,1 °C felbontás'], ['Páratartalom', '0…80 %RH, ±3 %RH, 0,1 % felbontás'], ['Busz', 'RS485, A+ / B−'], ['Gyári beállítás', 'cím 1, 9600 baud, 8N1']],
    iface: { type: 'modbus-rtu', slave: 1, baud: 9600, format: '8N1', bauds: [9600, 19200], responseMs: 100, pollMs: 1000 },
    points: [
      { name: 'Homerseklet', label: 'Hőmérséklet', fc: 4, reg: 1, type: 'Int', scale: 0.1, unit: '°C', comment: 'előjeles, pl. 235 = 23,5 °C, −205 = −20,5 °C' },
      { name: 'Paratartalom', label: 'Páratartalom', fc: 4, reg: 2, type: 'Int', scale: 0.1, unit: '%RH', comment: 'pl. 452 = 45,2 %' },
    ],
    blocks: [xymdBlock()],
    config: { slaveReg: 0x0101, baudReg: 0x0102 },
  }, {
    // Saját tesztmodul (firmware/TaltosIO_Nano): Arduino Nano / Uno mint távoli I/O-állomás a TáltosBuson – a PROFIBUS DP
    // decentrális perifériájának mintájára: ciklikus I/O, felügyeleti idő, a bemenetek bájtja = egy %IB, a kimeneteké = egy %QB.
    format: TDD_FORMAT, version: 1, id: 'taltos-io-n', vendor: 'Táltos (saját építés)', model: 'IO-N', name: 'Táltos IO-N – Arduino Nano/Uno távoli I/O',
    category: 'Relé- és I/O-modulok', builtin: true,
    desc: 'Tesztmodul otthon is meglévő Arduinóból: Nano (8 DI / 6 DQ / 2 AI) vagy Uno (8 DI / 4 DQ / 2 AI), TTL-RS485 modullal a D11/D12-n (firmware 1.2-től; az USB szabad marad). A PLC a bemeneteket %I-, a kimeneteket %Q-bitként látja (%In.0 = DI0, %Qn.0 = DQ0). Ha a PLC STOP-ban van vagy a busz megszakad, a felügyeleti idő (alap 1 s) után a kimenetek 0-ra kapcsolnak. Firmware és bekötés: firmware/TaltosIO_Nano.',
    specs: [['Lap', 'Arduino Nano vagy Uno (ATmega328P, 5 V)'], ['Digitális bemenetek', '8 × (D3…D10), belső felhúzóval, GND-re kapcsolva 1 (invertálható), 5 ms szűrés'],
      ['Digitális kimenetek', 'Nano: 6 × (A0…A5), Uno: 4 × (A0…A3) – 5 V, legfeljebb 20 mA / láb (relémodulhoz)'],
      ['Analóg bemenetek', '2 × 0…5 V, 10 bit (Nano: A6/A7, Uno: A4/A5) → 0…27648'], ['Busz', 'RS485 TTL-modullal: D11 ← a modul kimenete (RO), D12 → bemenete (DI), D2 DE/RE (MAX485), A+ / B−; legfeljebb 38400 baud'], ['USB', 'D0/D1 szabad: feltöltés és beállítás bekötött busszal is, USB-ről táplálva is működik'],
      ['Felügyeleti idő', '1000 ms (0x0103-as regiszter): ennyi ideig nincs kimeneti írás → kimenetek 0'], ['Gyári beállítás', 'cím 1, 9600 baud, 8N1 (a vázlat elején átírható)']],
    iface: { type: 'modbus-rtu', slave: 1, baud: 9600, format: '8N1', bauds: [9600, 19200, 38400], responseMs: 20, pollMs: 100 },
    points: [
      { name: 'DI', label: 'Digitális bemenetek DI0…DI7', fc: 4, reg: 0, type: 'Word', scale: 1, unit: '', bits: ['DI0', 'DI1', 'DI2', 'DI3', 'DI4', 'DI5', 'DI6', 'DI7'], comment: 'S7-bájtsorrend: a magas bájt = %IBn, %In.0 = DI0 … %In.7 = DI7' },
      { name: 'AI0', label: 'Analóg bemenet AI0', fc: 4, reg: 1, type: 'Int', scale: 1, unit: '', comment: '0…27648 = 0…5 V (NORM_X / SCALE_X-szel skálázható)' },
      { name: 'AI1', label: 'Analóg bemenet AI1', fc: 4, reg: 2, type: 'Int', scale: 1, unit: '', comment: '0…27648 = 0…5 V' },
      { name: 'Modulallapot', label: 'Modulállapot', fc: 4, reg: 3, type: 'Word', scale: 1, unit: '', comment: 'alsó bájt (%IBn+1): bit0 = felügyeleti idő lejárt (kimenetek 0), bit1 = még nem jött kimeneti írás, bit2 = EEPROM-beállítás' },
      { name: 'DQ', label: 'Digitális kimenetek DQ0…DQ7', fc: 6, reg: 0, type: 'Word', scale: 1, unit: '', bits: ['DQ0', 'DQ1', 'DQ2', 'DQ3', 'DQ4', 'DQ5', 'DQ6', 'DQ7'], comment: 'S7-bájtsorrend: %Qn.0 = DQ0 … (Nanón DQ0…DQ5, Unón DQ0…DQ3)' },
    ],
    config: { slaveReg: 0x0101, baudReg: 0x0102 },
  }].concat(simTdds());

  const TDD_NAME_RE = /^[A-Za-z_][A-Za-z0-9_]{0,23}$/;
  // A leíró ellenőrzése és kiegészítése alapértékekkel. Visszaad: { ok, errors: [szöveg], tdd }
  function validateTdd(src) {
    const errors = [];
    let d;
    try { d = typeof src === 'string' ? JSON.parse(src) : cloneTree(src); } catch (e) { return { ok: false, errors: ['Nem érvényes JSON: ' + e.message], tdd: null }; }
    if (!d || d.format !== TDD_FORMAT) return { ok: false, errors: ['Ez nem TaltosPLC eszközleíró (format: "' + TDD_FORMAT + '").'], tdd: null };
    d.version = d.version || 1;
    if (d.version > 1) errors.push('Újabb leíróverzió (' + d.version + ') – frissítsd a Studiót.');
    d.id = String(d.id || '').trim().toLowerCase();
    if (!/^[a-z0-9][a-z0-9._-]{1,47}$/.test(d.id)) errors.push('Azonosító: kisbetű, szám, pont, kötőjel (2–48 karakter), pl. "sajat.homero-1".');
    d.vendor = String(d.vendor || '').trim(); d.model = String(d.model || '').trim(); d.name = String(d.name || d.model || '').trim();
    if (!d.model) errors.push('Hiányzik a típus (model).');
    d.category = d.category || 'Egyéb'; d.desc = d.desc || ''; d.specs = Array.isArray(d.specs) ? d.specs.filter((x) => Array.isArray(x) && x[0]) : [];
    const f = d.iface = Object.assign({ type: 'modbus-rtu', slave: 1, baud: 9600, format: '8N1', bauds: null, responseMs: 200, pollMs: 1000 }, d.iface || {});
    if (f.type !== 'modbus-rtu') errors.push('Csak Modbus RTU interfész támogatott.');
    if (!(+f.slave >= 1 && +f.slave <= 247)) errors.push('Gyári slave-cím: 1…247.');
    if (MB_BAUDS.indexOf(+f.baud) < 0) errors.push('Gyári sebesség: ' + MB_BAUDS.join(', ') + ' baud lehet.');
    if (MB_FORMATS.indexOf(f.format) < 0) errors.push('Keretformátum: ' + MB_FORMATS.join(', ') + '.');
    f.bauds = Array.isArray(f.bauds) && f.bauds.length ? f.bauds.map(Number).filter((b) => MB_BAUDS.indexOf(b) >= 0) : [+f.baud];
    f.tcp = !!f.tcp; f.ip = String(f.ip || '').trim(); if (f.ip && !IPV4_RE.test(f.ip)) errors.push('Gyári IP-cím: érvénytelen (' + f.ip + ').');
    f.responseMs = Math.max(20, Math.min(5000, +f.responseMs || 200)); f.pollMs = Math.max(50, Math.min(60000, +f.pollMs || 1000));
    if (d.station) { const st = d.station; if (!(+st.di >= 0 && +st.di <= 16 && +st.dq >= 0 && +st.dq <= 16)) errors.push('Távoli I/O-állomás: legfeljebb 16 be- és 16 kimenet (station: { di, dq }).'); }
    d.points = Array.isArray(d.points) ? d.points : [];
    if (!d.points.length) errors.push('Legalább egy adatpont kell.');
    if (d.points.length > 32) errors.push('Legfeljebb 32 adatpont lehet.');
    const names = new Set();
    d.points.forEach((pt, i) => {
      const pre = `${i + 1}. adatpont (${pt.name || '?'}): `;
      pt.name = String(pt.name || '').trim(); pt.label = String(pt.label || pt.name).trim();
      pt.fc = +pt.fc; pt.reg = +pt.reg; pt.type = pt.type || 'Int';
      pt.scale = pt.scale === undefined || pt.scale === '' || pt.scale === null ? 1 : +pt.scale; pt.unit = pt.unit || ''; pt.comment = pt.comment || '';
      if (!TDD_NAME_RE.test(pt.name)) errors.push(pre + 'a név betűvel kezdődjön, csak ékezet nélküli betű, szám, aláhúzás (max. 24).');
      else if (names.has(pt.name.toLowerCase())) errors.push(pre + 'a név kétszer szerepel.');
      names.add(pt.name.toLowerCase());
      if (!TDD_FUNCS[pt.fc]) errors.push(pre + 'funkció: 03, 04 (olvasás) vagy 06 (írás).');
      if (!(pt.reg >= 0 && pt.reg <= 65535) || pt.reg !== Math.round(pt.reg)) errors.push(pre + 'a regisztercím 0…65535.');
      if (!TDD_TYPES[pt.type]) errors.push(pre + 'adattípus: ' + Object.keys(TDD_TYPES).join(', ') + '.');
      if (pt.fc === 6 && TDD_TYPES[pt.type] !== 1) errors.push(pre + 'írni (06) csak egy regisztert (Int/Word) lehet.');
      if (!(pt.scale > 0 || pt.scale < 0)) errors.push(pre + 'a szorzó nem lehet 0.');
      // bitenkénti Bool-változók (Táltos IO-N, 0.5.17): a Word-regiszter bitjei S7-bájtsorrendben (k. bit = %I(n + k/8).(k%8))
      if (pt.bits !== undefined && pt.bits !== null) {
        if (!Array.isArray(pt.bits) || pt.bits.length > 16) errors.push(pre + 'a bitnevek listája legfeljebb 16 elemű.');
        else if (pt.type !== 'Word') errors.push(pre + 'bitnevek csak Word típusú adatpontnak adhatók.');
        else pt.bits = pt.bits.map((b, k) => {
          const bn = b === null || b === undefined ? '' : String(b).trim();
          if (!bn) return '';
          if (!TDD_NAME_RE.test(bn)) errors.push(pre + `a(z) ${k}. bit neve („${bn}”) betűvel kezdődjön, csak ékezet nélküli betű, szám, aláhúzás.`);
          else if (names.has(bn.toLowerCase())) errors.push(pre + `a(z) „${bn}” név kétszer szerepel.`);
          names.add(bn.toLowerCase());
          return bn;
        });
      }
    });
    if (d.config) {
      for (const k of ['slaveReg', 'baudReg']) if (d.config[k] !== undefined && d.config[k] !== null && d.config[k] !== '' && !(+d.config[k] >= 0 && +d.config[k] <= 65535)) errors.push('Beállító regiszter (' + k + '): 0…65535.');
    }
    checkLibBlocks(d, errors);
    // a lekérdezések száma (a PLC legfeljebb 16-ot kezel)
    if (!errors.length && tddRequests(d).length > 8) errors.push('Túl sok külön lekérdezés (' + tddRequests(d).length + ') – tedd egymás mellé a regisztereket.');
    return { ok: !errors.length, errors, tdd: d };
  }
  // A leíró adatpontjaiból Modbus-kérések: az egymást követő (a listában is egymás utáni), azonos funkciójú, folytonos
  // regiszterű olvasási pontok egy kérésbe kerülnek (max. 32 regiszter); minden írási pont külön 06-os kérés.
  // Az I-címek az olvasási pontok listabeli sorrendjében folytonosak, a Q-címek az írási pontokéban.
  function tddRequests(d) {
    const reqs = [];
    let iOff = 0, qOff = 0, cur = null;
    d.points.forEach((pt, i) => {
      const n = TDD_TYPES[pt.type] || 1;
      if (pt.fc === 6) { reqs.push({ fc: 6, reg: pt.reg, qty: 1, write: true, off: qOff, points: [i] }); qOff += 2; cur = null; return; }
      if (cur && cur.fc === pt.fc && pt.reg === cur.reg + cur.qty && cur.qty + n <= 32) { cur.qty += n; cur.points.push(i); }
      else { cur = { fc: pt.fc, reg: pt.reg, qty: n, write: false, off: iOff, points: [i] }; reqs.push(cur); }
      iOff += n * 2;
    });
    return reqs;
  }
  // Az eszköz I/Q igénye bájtban és a lekérdezések (= állapotbájtok) száma
  function tddIoSize(d) {
    const r = tddRequests(d);
    let i = 0, q = 0;
    for (const x of r) { if (x.write) q += 2; else i += x.qty * 2; }
    return { iBytes: i, qBytes: q, requests: r.length };
  }
  // állapotbájtok: RS485-ön lekérdezésenként egy, Etherneten az egész eszközé egy (a partner állapota)
  const fieldStatusCount = (dev, tdd) => (dev.conn === 'eth' ? 1 : tddRequests(tdd).length);
  const tddKey = (d) => d.id;
  function findTdd(sol, id) {
    const own = sol && Array.isArray(sol.descriptors) ? sol.descriptors.find((x) => x.id === id) : null;
    return own || BUILTIN_TDD.find((x) => x.id === id) || null;
  }
  const fieldDevicesOf = (sol, plcId) => (sol ? sol.devices.filter((d) => d.type === 'mbdev' && (plcId === undefined || d.master === plcId)) : []);

  // ------------------------------------------------------------------
  // HMI-panelek (Studio 0.5.12, fw 0.4.2) – az ipari terepi buszok (PROFINET IO controller / IO device) mintájára:
  //  - a PLC a vezérlő: ő keresi meg a panelt (RS485-ön slave-címmel, hálózaton eszköznévvel – <név>.local – vagy IP-vel),
  //    és a frissítési időnként ciklikusan adatot cserél vele (a panel csak válaszol: Modbus RTU slave / TCP szerver);
  //  - felügyeleti idő (watchdog) = 3 × frissítési idő (legalább 1 s): ennyi adatcsere nélküli idő után a PLC az állapotbájtban
  //    „nem válaszol”-t jelez, a panel pedig letiltja a kezelőelemeit;
  //  - elvárt és tényleges konfiguráció: a panel a letöltött HMI-tervének aláírását (a HMI-változótábla CRC32-je) adja,
  //    eltérésnél a PLC nem ír és nem fogad írást (állapot 3), idegen eszköznél azonossághiba (állapot 4);
  //  - állapotbájt a %I-területen (mint az eszközdiagnosztika), a programból lekérdezhető.
  // A panel saját HMI-eszköz (0.5.13): saját képernyők (panel.hmi), a PLC-vel csak változóértékek és diagnosztika mennek.
  const PANEL_MODELS = {
    tpanel7: { name: 'Táltos Panel 7"', order: 'TPLC-PNL7', size: '800x480', status: 'fejlesztés alatt',
      desc: 'Önálló kezelőpanel 7"-os kapacitív érintőkijelzővel (ESP32-S3, 800×480). Saját firmware fut rajta, böngésző nélkül: a saját, a Studióban tervezett HMI-képernyőit jeleníti meg, a PLC-vel RS485-ön (Modbus RTU) vagy hálózaton (Modbus TCP, WiFi vagy W5500-as Ethernet) cserél adatot.',
      specs: [['Kijelző', '7", 800×480, kapacitív érintés (GT911)'], ['Processzor', 'ESP32-S3, 2 mag, 240 MHz, 8 MB PSRAM, 16 MB flash'], ['Kapcsolat a PLC-vel', 'RS485 (Modbus RTU slave) · WiFi vagy Ethernet (Modbus TCP szerver)'], ['Adatcsere', 'ciklikus, a PLC frissítési idejével; felügyeleti idő = 3 × frissítési idő'], ['Változók', 'a PLC változói közül, amelyeket a panel képernyői használnak, legfeljebb 512'], ['Táp', '5 V (USB-C) – a Waveshare ESP32-S3-Touch-LCD-7 lapon']],
      limits: ['A panelnek saját HMI-képernyői vannak (a fában a panel alatt), a webes HMI-től függetlenül.', 'Ha a panel képernyői más PLC-változót használnak, a PLC-t is le kell tölteni (a PLC-ben van a panel elvárt változótáblája).', 'Egy RS485-buszon a panel is egy slave: a PLC lekérdezéseinek számába beleszámít (legfeljebb 16).', 'TCP-n a PLC-nek és a panelnek ugyanazon a hálózaton kell lennie (a PLC WiFije az Eszközkonfigurációban).', 'Gyors folyamathoz és biztonsági funkcióhoz (vészleállító!) a HMI nem való.'] },
  };
  const PANEL_CONNS = { rtu: 'RS485 – Modbus RTU (a PLC buszán)', wifi: 'WiFi – Modbus TCP', eth: 'Ethernet (W5500) – Modbus TCP' };
  const panelsOf = (sol, plcId) => (sol ? sol.devices.filter((d) => d.type === 'hmipanel' && (plcId === undefined || d.master === plcId)) : []);
  const panelWdMs = (per) => Math.max(1000, Math.min(60000, (+per || 200) * 3));
  function createPanel(sol, model, name) {
    const n = name || uniqueDeviceName(sol, 'Panel');
    const d = { type: 'hmipanel', id: newId(), model: PANEL_MODELS[model] ? model : 'tpanel7', name: n, master: null, conn: 'rtu', slave: 10,
      host: hostNameFor(n), ip: '', periodMs: 200, statusAddr: '', pos: null, hmi: null };
    normalizePanelHmi(d);
    return d;
  }
  // A panel saját HMI-je (0.5.13): ugyanaz a modell, mint a webes HMI-é (project.hmi), de a panelen él – a képernyők mérete
  // a panel kijelzőjéé. A PLC-vel csak a változók értéke és a diagnosztika megy.
  function normalizePanelHmi(d) {
    normalizeHmi(d);
    const m = PANEL_MODELS[d.model] || PANEL_MODELS.tpanel7;
    d.hmi.size = m.size;
    d.hmi.reflow = false;
    return d.hmi;
  }
  // a panel HMI-jének fordítási „projektje”: a PLC változói és DB-i, de a panel képernyői
  const panelHmiProject = (plc, panel) => Object.assign({}, plc, { hmi: panel.hmi, name: panel.name });
  // Régi (0.5.12-es) panel, amely még a PLC webes HMI-jét mutatta: a képernyők másolata új azonosítókkal (a képernyőváltók
  // és a kezdőképernyő az új azonosítókra mutatnak), így a panel ugyanúgy néz ki, de már a saját HMI-jét szerkeszted.
  function copyHmi(h) {
    const c = JSON.parse(JSON.stringify(h));
    const map = new Map();
    for (const sc of c.screens || []) { const nid = newId(); map.set(sc.id, nid); sc.id = nid; for (const o of sc.objects || []) o.id = newId(); }
    for (const sc of c.screens || []) for (const o of sc.objects || []) if (o.type === 'nav' && map.has(o.target)) o.target = map.get(o.target);
    if (map.has(c.start)) c.start = map.get(c.start);
    delete c.name;
    return c;
  }
  function panelTags(d) {
    if (!d.statusAddr) return [];
    return [{ name: d.name.replace(/[^A-Za-z0-9_]/g, '_') + '_Allapot', type: 'Byte', addr: d.statusAddr,
      comment: `${d.name} (HMI-panel): 0 = rendben, 1 = nem válaszol (felügyeleti idő lejárt), 2 = hibás keret, 3 = eltérő HMI-terv a panelen, 4 = nem HMI-panel, 16#FF = még nincs adat` }];
  }
  function assignPanelAddr(sol, plc, d) {
    const u = usedIoBytes(sol, plc, d);
    let st = freeRun(u.I, 1, 40, 1); if (st < 0) st = freeRun(u.I, 1, 0, 1);
    d.statusAddr = st >= 0 ? '%IB' + st : '';
  }
  function panelAddrFree(sol, plc, d) {
    const a = parseAddress(d.statusAddr || '');
    return !!a && a.area === AREA.I && a.width === 1 && a.offset < 64 && !usedIoBytes(sol, plc, d).I.has(a.offset);
  }
  const IPV4_RE = /^(25[0-5]|2[0-4]\d|1?\d?\d)(\.(25[0-5]|2[0-4]\d|1?\d?\d)){3}$/;
  // ---- TáltosNet-interfész (Studio 0.10.0, fw 0.8.0 – a felhasználó kérésére, 2026-12-17; TIA: PROFINET-interfész → Ethernet-címek) ----
  // `device.netIf` = { ipMode: 'project' (IP a projektben, letöltéssel kerül a PLC-re) | 'device' (közvetlenül az eszközön: DHCP vagy
  // online kiosztás), ip, mask, gwOn (router használata), gw, nameMode: 'project' | 'device' (az eszköznév = `device.host`), subnet
  // (alhálózat-objektum azonosítója a `sol.subnets`-ben, '' = nincs hálózatba kötve) }. Régi projektben 'device' (változatlan működés).
  const IP_DEFAULT_MASK = '255.255.255.0', IP_DEFAULT_BASE = '192.168.0.';
  const HOST_RE = /^[a-z0-9]([a-z0-9-]{0,30}[a-z0-9])?$/;
  function netIfOf(dev) {
    const n = Object.assign({ ipMode: 'device', ip: '', mask: IP_DEFAULT_MASK, gwOn: false, gw: '', nameMode: 'device', subnet: '', medium: 'wifi' }, (dev && dev.netIf) || {});
    n.medium = n.medium === 'eth' ? 'eth' : 'wifi'; // melyik porton (Studio 0.10.1): vezetékes Ethernet csak `eth: true` katalógustételen
    n.ipMode = n.ipMode === 'project' ? 'project' : 'device'; n.nameMode = n.nameMode === 'project' ? 'project' : 'device';
    n.ip = String(n.ip || '').trim(); n.mask = String(n.mask || IP_DEFAULT_MASK).trim(); n.gw = String(n.gw || '').trim(); n.gwOn = !!n.gwOn; n.subnet = n.subnet || '';
    return n;
  }
  const ipToInt = (s) => (IPV4_RE.test(String(s || '')) ? String(s).split('.').reduce((a, x) => a * 256 + +x, 0) >>> 0 : null);
  const intToIp = (n) => [24, 16, 8, 0].map((k) => (n >>> k) & 255).join('.');
  // érvényes (folytonos) alhálózati maszk – /8…/30
  function maskBits(m) {
    const n = ipToInt(m); if (n === null) return -1;
    let b = 0; while (b < 32 && (n & (0x80000000 >>> b))) b++;
    return ((n << b) >>> 0) === 0 && b >= 8 && b <= 30 ? b : -1;
  }
  const netOf = (ip, mask) => (ipToInt(ip) & ipToInt(mask)) >>> 0;
  function sameSubnet(a, b, mask) { return ipToInt(a) !== null && ipToInt(b) !== null && maskBits(mask) > 0 && netOf(a, mask) === netOf(b, mask); }
  // a PLC projektben beállított IP-címe ('' = nincs a projektben)
  function plcIpOf(dev) { const n = netIfOf(dev); return n.ipMode === 'project' && IPV4_RE.test(n.ip) ? n.ip : ''; }
  // az interfész saját hibái (a fordító ezekből ad hibát): [üzenet]
  function checkNetIf(dev) {
    const n = netIfOf(dev), out = [];
    if (n.ipMode === 'project') {
      const bits = maskBits(n.mask);
      if (!IPV4_RE.test(n.ip)) out.push(`érvénytelen IP-cím (${n.ip || 'üres'}).`);
      if (bits < 0) out.push(`érvénytelen alhálózati maszk (${n.mask}) – pl. 255.255.255.0.`);
      if (IPV4_RE.test(n.ip) && bits > 0) {
        const ip = ipToInt(n.ip), host = (ip & ~ipToInt(n.mask)) >>> 0, all = (~ipToInt(n.mask)) >>> 0;
        if (host === 0) out.push(`a(z) ${n.ip} az alhálózat címe (${intToIp(netOf(n.ip, n.mask))}/${bits}), nem lehet eszköz címe.`);
        else if (host === all) out.push(`a(z) ${n.ip} az alhálózat szórási (broadcast) címe, nem lehet eszköz címe.`);
        if ((ip >>> 24) === 127 || (ip >>> 24) >= 224 || (ip >>> 24) === 0) out.push(`a(z) ${n.ip} nem használható eszközcímnek (fenntartott tartomány).`);
        if (n.gwOn) {
          if (!IPV4_RE.test(n.gw)) out.push(`érvénytelen router-cím (${n.gw || 'üres'}).`);
          else if (!sameSubnet(n.gw, n.ip, n.mask)) out.push(`a router (${n.gw}) nincs a PLC alhálózatában (${intToIp(netOf(n.ip, n.mask))}/${bits}).`);
          else if (n.gw === n.ip) out.push('a router címe nem lehet a PLC saját címe.');
        }
      }
    }
    if (n.nameMode === 'project' && !HOST_RE.test(String((dev && dev.host) || ''))) out.push(`érvénytelen eszköznév (${(dev && dev.host) || 'üres'}) – kisbetű, szám, kötőjel, legfeljebb 32 karakter.`);
    return out;
  }
  // alhálózat-objektumok (TIA: „PN/IE_1”): sol.subnets = [{ id, name }]
  function subnetsOf(sol) { if (sol && !Array.isArray(sol.subnets)) sol.subnets = []; return sol ? sol.subnets : []; }
  function subnetById(sol, id) { return id ? subnetsOf(sol).find((x) => x.id === id) || null : null; }
  function addSubnet(sol) {
    const used = new Set(subnetsOf(sol).map((x) => x.name.toLowerCase()));
    let i = 1; while (used.has(('TaltosNet_' + i).toLowerCase())) i++;
    const sn = { id: newId(), name: 'TaltosNet_' + i };
    sol.subnets.push(sn);
    return sn;
  }
  // az alhálózat tagjai (PLC-k) és a közös hálózatcímük (az első projekt-IP-s tag szerint)
  function subnetMembers(sol, id) { return plcsOf(sol).filter((p) => netIfOf(p.device).subnet === id); }
  // panel vagy Modbus TCP-s terepi eszköz saját IP-címmel
  const usesIp = (d) => (d.type === 'hmipanel' || (d.type === 'mbdev' && d.conn === 'eth')) && !!d.ip;
  // Ipari switch (0.21.0): az alhálózat Ethernet-elosztója a hálózati nézetben
  const SWITCH_MODELS = {
    sw5: { name: 'Ipari switch, 5 port', order: 'TPLC-SW5', ports: 5 }, sw8: { name: 'Ipari switch, 8 port', order: 'TPLC-SW8', ports: 8 }, sw16: { name: 'Ipari switch, 16 port', order: 'TPLC-SW16', ports: 16 },
  };
  const switchesOf = (sol, subnet) => (sol ? sol.devices.filter((d) => d.type === 'netsw' && (subnet === undefined || d.subnet === subnet)) : []);
  function createSwitch(sol, model, name) { return { type: 'netsw', id: newId(), name: name || uniqueDeviceName(sol, 'Switch'), model: SWITCH_MODELS[model] ? model : 'sw8', subnet: '', pos: null }; }
  // az alhálózat vezetékes résztvevői: Ethernet-porton lévő PLC-k és a tagok PLC-ihez Etherneten kötött eszközök
  function wiredMembers(sol, subnet) {
    const m = subnetMembers(sol, subnet), ids = new Set(m.map((p) => p.id));
    return m.filter((p) => netIfOf(p.device).medium === 'eth' && hasEth(p.device)).map((p) => p.device.name)
      .concat(sol.devices.filter((d) => (d.type === 'mbdev' || d.type === 'hmipanel') && d.conn === 'eth' && ids.has(d.master)).map((d) => d.name));
  }
  // '' = rendben, különben mi hiányzik az alhálózat kábelezéséhez
  function switchProblem(sol, subnet) {
    if (sol.space === 'plc') return '';   // a PLC-térben nincs switch a katalógusban
    const n = wiredMembers(sol, subnet).length, sw = switchesOf(sol, subnet), sn = subnetById(sol, subnet);
    if (!sn || n < 3 && !sw.length) return '';
    if (!sw.length) return `a(z) ${sn.name} alhálózaton ${n} vezetékes eszköz van, de nincs switch – egy kábel csak két eszközt köt össze. Tegyél be egy ipari switchet a katalógusból.`;
    const free = sw.reduce((a, d) => a + SWITCH_MODELS[d.model].ports, 0) - 2 * (sw.length - 1);
    return n > free ? `a(z) ${sn.name} alhálózaton ${n} vezetékes eszköznek kellene hely, de a switcheken összesen csak ${free} port használható.` : '';
  }
  // a következő szabad IP-cím (alap: 192.168.0.1-től, vagy a megadott alhálózatban)
  function freePlcIp(sol, exceptPlc, subnetId) {
    const used = new Set();
    for (const p of plcsOf(sol)) if (p !== exceptPlc) { const ip = plcIpOf(p.device); if (ip) used.add(ip); }
    for (const d of (sol && sol.devices) || []) if (d !== exceptPlc && usesIp(d)) used.add(d.ip);
    let base = IP_DEFAULT_BASE, mask = IP_DEFAULT_MASK;
    const ref = subnetId ? subnetMembers(sol, subnetId).find((p) => p !== exceptPlc && plcIpOf(p.device)) : null;
    if (ref) { const n = netIfOf(ref.device); base = null; mask = n.mask; const net = netOf(n.ip, mask), all = (~ipToInt(mask)) >>> 0;
      for (let h = 1; h < all && h < 65535; h++) { const ip = intToIp((net + h) >>> 0); if (!used.has(ip)) return ip; } return ''; }
    for (let h = 1; h < 255; h++) if (!used.has(base + h)) return base + h;
    return '';
  }
  // Egy PLC interfészének hálózati hibái a projektben (a plcContext adja a fordítónak): IP-ütközés az alhálózatban,
  // alhálózaton belül eltérő hálózatcím
  function netIfSolErrors(sol, plc) {
    const out = [], n = netIfOf(plc.device), ip = plcIpOf(plc.device);
    if (!n.subnet) return out;
    const sn = subnetById(sol, n.subnet);
    if (!sn) return out;
    for (const p of subnetMembers(sol, n.subnet)) {
      if (p === plc) continue;
      const pip = plcIpOf(p.device);
      if (ip && pip === ip) out.push({ msg: `IP-cím ütközés a(z) ${sn.name} alhálózatban: ${ip} – ${p.device.name} is ezt használja.` });
      else if (ip && pip && !sameSubnet(ip, pip, n.mask)) out.push({ warn: true, msg: `${p.device.name} (${pip}) a(z) ${sn.name} alhálózat tagja, de más hálózatcímmel (${plc.device.name}: ${ip}/${maskBits(n.mask)}) – a két eszköz közvetlenül nem éri el egymást.` });
      if (ip && pip && netIfOf(p.device).mask !== n.mask && sameSubnet(ip, pip, n.mask)) out.push({ warn: true, msg: `${p.device.name} alhálózati maszkja (${netIfOf(p.device).mask}) eltér ettől (${n.mask}) ugyanabban az alhálózatban.` });
    }
    for (const d of sol.devices) if (usesIp(d) && d.ip === ip) out.push({ msg: `IP-cím ütközés: ${ip} – a(z) ${d.name}${d.type === 'hmipanel' ? ' HMI-panel' : ''} is ezt használja.` });
    { const m = switchProblem(sol, n.subnet); if (m) out.push({ warn: true, msg: m }); }
    return out;
  }
  // a partner elérhető-e IP-n a PLC-ről (azonos hálózat, vagy van router): '' = rendben, különben a hiba szövege
  function ipReach(dev, partnerIp) {
    const n = netIfOf(dev), ip = plcIpOf(dev);
    if (!ip || !IPV4_RE.test(partnerIp || '') || sameSubnet(ip, partnerIp, n.mask) || n.gwOn) return '';
    return `a partner (${partnerIp}) más alhálózatban van, mint ez a PLC (${ip}/${maskBits(n.mask)}), és nincs megadva router – nem érhető el.`;
  }
  // a programkép 'IPC1' függeléke: jelzők (bit0 IP a projektből, bit1 eszköznév a projektből, bit2 router) ip[4] maszk[4] router[4] név[32]
  function ipcTrailer(dev) {
    const n = netIfOf(dev);
    if (n.ipMode !== 'project' && n.nameMode !== 'project') return new Uint8Array(0);
    const t = new Uint8Array(49);
    t.set([0x49, 0x50, 0x43, 0x31], 0);
    const ipProj = n.ipMode === 'project' && IPV4_RE.test(n.ip) && maskBits(n.mask) > 0;
    t[4] = (ipProj ? 1 : 0) | (n.nameMode === 'project' ? 2 : 0) | (ipProj && n.gwOn && IPV4_RE.test(n.gw) ? 4 : 0);
    if (ipProj) { t.set(n.ip.split('.').map(Number), 5); t.set(n.mask.split('.').map(Number), 9); if (t[4] & 4) t.set(n.gw.split('.').map(Number), 13); }
    if (n.nameMode === 'project') t.set(new TextEncoder().encode(String(dev.host || '')).slice(0, 32), 17);
    return t;
  }

  // a programkép 'ETH1' függeléke (fw 0.16.0): jelzők (bit0: a TáltosNet-interfész az Ethernet-porton van, a projekt IP-címe azé) SCLK MISO MOSI CS
  function ethTrailer(dev) {
    if (!ethOnDevice(dev)) return new Uint8Array(0);
    const w = ethPinsOf(dev);
    return Uint8Array.from([0x45, 0x54, 0x48, 0x31, netIfOf(dev).medium === 'eth' ? 1 : 0, w.sclk & 255, w.miso & 255, w.mosi & 255, w.cs & 255]);
  }

  // Kommunikációs terhelés (fw 0.16.5; ipari minta: „Communication load” a CPU tulajdonságai közt): az egymagos lapkán a futásidőnek legfeljebb
  // ekkora része a hálózaté. device.commLoad = 15..50 %, alap 20; csak az eltérő érték kerül a programképbe ('COM1', 5 bájt).
  const COMM_LOAD = { min: 15, max: 50, def: 20 };
  function commLoadOf(dev) { const v = Math.round(+(dev && dev.commLoad)); return v ? Math.max(COMM_LOAD.min, Math.min(COMM_LOAD.max, v)) : COMM_LOAD.def; }
  // egymagos-e a lapka (C6, C3): a program és a hálózat ugyanazon a magon osztozik
  const singleCore = (dev) => /^ESP32-C/i.test((PROFILES[dev.profile] || {}).chip || '');
  function commLoadTrailer(dev) {
    const v = commLoadOf(dev);
    return singleCore(dev) && v !== COMM_LOAD.def ? Uint8Array.from([0x43, 0x4F, 0x4D, 0x31, v]) : new Uint8Array(0);
  }

  // Pontos idő (Studio 0.14.0, fw 0.12.0; TIA: Eszközkonfiguráció → Pontos idő / Időszinkronizálás)
  // device.clock = { off (perc), dst, dstOff (perc), start/end [hónap, hét 1..5, nap 1..7 (1 = vasárnap), óra, perc], ntp, ntpServers [4 IP], ntpIntervalS }
  function clockCfgOf(dev) {
    const c = (dev && dev.clock) || {};
    const rule = (r, d) => (Array.isArray(r) && r.length === 5 ? r.map((v) => v | 0) : d.slice());
    return {
      off: Number.isFinite(c.off) ? c.off | 0 : TZ_DEFAULT.off,
      dst: c.dst === undefined ? TZ_DEFAULT.dst : !!c.dst,
      dstOff: Number.isFinite(c.dstOff) ? c.dstOff | 0 : TZ_DEFAULT.dstOff,
      start: rule(c.start, TZ_DEFAULT.start), end: rule(c.end, TZ_DEFAULT.end),
      ntp: !!c.ntp, ntpServers: [0, 1, 2, 3].map((i) => String((c.ntpServers || [])[i] || '').trim()),
      ntpIntervalS: Number.isFinite(c.ntpIntervalS) ? c.ntpIntervalS | 0 : 10,
    };
  }
  function checkClockCfg(c) {
    const out = [];
    if (c.off < -720 || c.off > 840) out.push('az időzóna eltolása −12:00 … +14:00 lehet.');
    if (c.dst) {
      if (c.dstOff < 0 || c.dstOff > 120) out.push('a nyári időszámítás eltolása 0 … 120 perc lehet.');
      for (const [nm, r] of [['kezdete', c.start], ['vége', c.end]])
        if (!(r[0] >= 1 && r[0] <= 12 && r[1] >= 1 && r[1] <= 5 && r[2] >= 1 && r[2] <= 7 && r[3] >= 0 && r[3] <= 23 && r[4] >= 0 && r[4] <= 59)) out.push(`a nyári idő ${nm} hibás.`);
    }
    if (c.ntp) {
      const ips = c.ntpServers.filter(Boolean);
      if (!ips.length) out.push('az NTP-hez legalább egy kiszolgáló IP-címe kell.');
      ips.forEach((ip) => { if (!IPV4_RE.test(ip)) out.push(`hibás NTP-kiszolgáló cím: ${ip} (IPv4-cím kell).`); });
      if (c.ntpIntervalS < 10 || c.ntpIntervalS > 86400) out.push('az NTP frissítési ideje 10 … 86400 s lehet.');
    }
    return out;
  }
  const clockIsDefault = (c) => !c.ntp && c.off === TZ_DEFAULT.off && c.dst === TZ_DEFAULT.dst && c.dstOff === TZ_DEFAULT.dstOff && c.start.join() === TZ_DEFAULT.start.join() && c.end.join() === TZ_DEFAULT.end.join();
  // 'TMZ1' függelék (38 bájt): eltolás i16, nyári eltolás i16, jelzők (bit0 nyári idő, bit1 NTP), kezdet[5], vég[5], NTP-db, időköz u16, 4 × ip[4]
  function tmzTrailer(dev, used) {
    const c = clockCfgOf(dev);
    if (!used && clockIsDefault(c)) return new Uint8Array(0);
    const t = new Uint8Array(38);
    t.set([0x54, 0x4D, 0x5A, 0x31], 0);
    const w16 = (o, v) => { t[o] = v & 255; t[o + 1] = (v >> 8) & 255; };
    w16(4, c.off); w16(6, c.dstOff);
    const ips = c.ntp ? c.ntpServers.filter((ip) => IPV4_RE.test(ip)) : [];
    t[8] = (c.dst ? 1 : 0) | (ips.length ? 2 : 0);
    t.set(c.start, 9); t.set(c.end, 14);
    t[19] = ips.length; w16(20, c.ntpIntervalS);
    ips.forEach((ip, i) => t.set(ip.split('.').map(Number), 22 + i * 4));
    return t;
  }

  // A panelre letöltendő projekt (a panel-firmware ebből rajzol): a HMI futtatási modellje + a változók regiszterei + aláírás.
  // compiled: a PLC fordítása (a HMI-változók címeihez). Visszaad: { ok, errors, warnings, project, json }
  function compilePanel(sol, panel, compiled) {
    const errors = [], warnings = [];
    const plc = panel.master ? plcsOf(sol).find((p) => p.id === panel.master) : null;
    if (!plc) return { ok: false, errors: [{ msg: `${panel.name}: nincs PLC-hez kötve.` }], warnings, project: null, json: '' };
    normalizePanelHmi(panel);
    const c = compiled || compileProject(plc, plcContext(sol, plc));
    const hc = compileHmi(panelHmiProject(plc, panel), c);
    errors.push(...hc.errors); warnings.push(...hc.warnings);
    if (!hmiHasContent(panel)) warnings.push({ msg: `${panel.name}: a panel HMI-képernyői üresek.` });
    const bus = Object.assign(modbusDefaults(plc.device.profile), plc.device.modbus || {});
    const regs = (t) => (t.type === 'Bool' || TYPE_SIZE[TYPE_BY_NAME[t.type]] <= 2 ? 1 : 2);
    let r = 0;
    const tags = hc.tags.map((t) => { const o = { type: t.type, w: t.w, reg: r, n: regs(t), name: t.name }; r += o.n; return o; });
    const sig = crc32(hc.tagsBin);
    const project = {
      format: 'taltos-panel', version: 1, studio: VERSION, name: panel.name, model: panel.model,
      conn: { type: panel.conn, slave: +panel.slave, baud: +bus.baud, format: bus.format || '8N1', host: panel.host, ip: panel.ip || '', port: 502 },
      plc: { name: plc.device.name, host: plc.device.host }, periodMs: +panel.periodMs, watchdogMs: panelWdMs(panel.periodMs),
      sig, regs: r, tags, hmi: hc.model,
    };
    const json = JSON.stringify(project);
    return { ok: !errors.length, errors, warnings, project, json, tagsBin: hc.tagsBin };
  }
  // Egy terepi eszköz adatpontjainak PLC-címe: [{ point, addr ('%IW20' / '%ID20' / '%QW10'), area }]
  function fieldPointAddrs(dev, tdd) {
    const out = [];
    const ia = parseAddress(dev.iAddr || ''), qa = parseAddress(dev.qAddr || '');
    for (const r of tddRequests(tdd)) {
      let o = r.off;
      for (const pi of r.points) {
        const pt = tdd.points[pi], n = TDD_TYPES[pt.type] || 1;
        const base = r.write ? qa : ia;
        out.push({ point: pt, index: pi, area: r.write ? 'Q' : 'I', addr: base ? `%${r.write ? 'Q' : 'I'}${n === 2 ? 'D' : 'W'}${base.offset + o}` : '' });
        o += n * 2;
      }
    }
    return out;
  }
  // Az állapotbájtok címei kérésenként (a statusAddr-tól folytonosan)
  function fieldStatusAddrs(dev, tdd) {
    const sa = parseAddress(dev.statusAddr || '');
    return Array.from({ length: fieldStatusCount(dev, tdd) }, (_, k) => (sa ? '%IB' + (sa.offset + k) : ''));
  }
  // Skálázás (Studio 0.5.4): olvasott adatpont → valós érték (Real) = nyers × szorzó + eltolás, a %MD-területen.
  // `dev.scaleAddr` = a skálázott értékek kezdőcíme (%MDn, pontonként 4 bájt, egymás után), `dev.scaling[pont neve]` =
  // { on, mul, off } – ha nincs, a leíróból: bekapcsolva, ha a leíró szorzója nem 1. A fordító az OB1 elején számolja.
  function fieldScaleOf(dev, pt) {
    const s = (dev.scaling || {})[pt.name] || {};
    const num = (v, d) => (v === undefined || v === null || v === '' || !isFinite(+v) ? d : +v);
    return { on: s.on === undefined ? pt.scale !== 1 : !!s.on, mul: num(s.mul, pt.scale), off: num(s.off, 0) };
  }
  function fieldScaledPoints(dev, tdd) {
    const base = parseAddress(dev.scaleAddr || '');
    const list = fieldPointAddrs(dev, tdd).filter((x) => x.area === 'I' && fieldScaleOf(dev, x.point).on);
    return list.map((x, k) => Object.assign({}, x, fieldScaleOf(dev, x.point), { out: base && base.area === AREA.M ? '%MD' + (base.offset + k * 4) : '' }));
  }
  // Valós számként kiírt állandó (a fordító Real állandóként értelmezi)
  function realConst(v) { const t = String(+v); return /[.eE]/.test(t) || /inf|nan/i.test(t) ? t : t + '.0'; }

  // ---- Hardverazonosítók (Studio 0.23.0) ----
  // Minden terepi eszköznek saját, a projektben egyedi azonosítója van (dev.hwId, 256-tól); a programban rendszerállandóként
  // ("Eszköznév~IO", HW_IO) szerepel. Az azonosító az eszköz átnevezésekor, áthelyezésekor sem változik.
  const HW_ID_BASE = 256;
  const hwConstName = (dev) => dev.name + '~IO';
  function ensureHwIds(sol) {
    const devs = sol ? sol.devices.filter((d) => d.type === 'mbdev') : [], used = new Set(), todo = [];
    for (const d of devs) {
      if (Number.isInteger(d.hwId) && d.hwId >= HW_ID_BASE && d.hwId <= 65535 && !used.has(d.hwId)) used.add(d.hwId); else todo.push(d);
    }
    let id = HW_ID_BASE;
    for (const d of todo) { while (used.has(id)) id++; d.hwId = id; used.add(id); }
  }
  // Egy PLC rendszerállandói: a hozzá kötött eszközök azonosítója és I/O-területe (a DPRD_DAT / DPWR_DAT 'HWI1' táblája)
  function hwConstsOf(sol, plc) {
    if (!sol || !plc) return [];
    ensureHwIds(sol);
    const out = [];
    for (const d of fieldDevicesOf(sol, plc.id)) {
      const tdd = findTdd(sol, d.tdd); if (!tdd) continue;
      const sz = tddIoSize(tdd), i = parseAddress(d.iAddr || ''), q = parseAddress(d.qAddr || ''), st = parseAddress(fieldStatusAddrs(d, tdd)[0] || '');
      let rd = 0, wr = 0;   // melyik állapotbájt tartozik az olvasáshoz / íráshoz
      if (d.conn === 'eth') rd = wr = 1; else tddRequests(tdd).forEach((r, k) => { if (r.write) wr |= 1 << k; else rd |= 1 << k; });
      out.push({ name: hwConstName(d), id: d.hwId, dev: d.id, devName: d.name, tdd: d.tdd, model: tdd.model, iOff: i ? i.offset : 0, iLen: i ? sz.iBytes : 0, qOff: q ? q.offset : 0, qLen: q ? sz.qBytes : 0, st: st ? st.offset : 0xFFFF, rd, wr });
    }
    return out;
  }
  // ---- Az eszközleíró funkcióblokkjai (Studio 0.23.0) ----
  // tdd.blocks: [{ name, type 'FB'|'FC', title, comment, version, lang, iface, networks }] – a projekt blokkjaival azonos forma.
  // Használatkor a blokk másolata a PLC programblokkjai közé kerül (lib = { tdd, name, version }), onnantól szerkeszthető.
  const LIB_BLOCK_NAME = /^[A-Za-z_áéíóöőúüűÁÉÍÓÖŐÚÜŰ][\wáéíóöőúüűÁÉÍÓÖŐÚÜŰ]*$/;
  function checkLibBlocks(d, errors) {
    if (d.blocks === undefined || d.blocks === null) { delete d.blocks; return; }
    if (!Array.isArray(d.blocks) || d.blocks.length > 8) { errors.push('A funkcióblokkok listája legfeljebb 8 elemű lehet.'); return; }
    const names = new Set();
    d.blocks.forEach((b, i) => {
      const pre = `${i + 1}. funkcióblokk (${(b && b.name) || '?'}): `;
      if (!b || (b.type !== 'FB' && b.type !== 'FC')) { errors.push(pre + 'csak FB vagy FC lehet.'); return; }
      if (!LIB_BLOCK_NAME.test(String(b.name || ''))) errors.push(pre + 'érvénytelen név.');
      const key = String(b.name).toLowerCase(); if (names.has(key)) errors.push(pre + 'a név kétszer szerepel.'); names.add(key);
      b.version = String(b.version || '1.0'); b.title = String(b.title || ''); b.comment = String(b.comment || ''); b.lang = b.lang === 'FBD' ? 'FBD' : 'LAD';
      if (!b.iface || typeof b.iface !== 'object' || Array.isArray(b.iface)) b.iface = {};
      for (const sn of Object.keys(b.iface)) if (sn !== 'Return' && !Array.isArray(b.iface[sn])) errors.push(pre + `hibás interfész (${sn}).`);
      if (!Array.isArray(b.networks) || b.networks.some((n) => !n || !n.root || n.root.t !== 'S' || !Array.isArray(n.root.items))) { errors.push(pre + 'hiányzó vagy hibás hálózatok.'); return; }
      const why = libBlockProblem(b); if (why) errors.push(pre + why);
    });
    if (!d.blocks.length) delete d.blocks;
  }
  // önállóan másolható-e: nem hívhat más blokkot, nem használhat adatblokkot, saját adattípust, PLC-változót vagy abszolút címet
  function libBlockProblem(b) {
    let why = '';
    const text = (x) => { const s = String(x === undefined || x === null ? '' : x).trim(); if (!why && s && (s[0] === '"' || s[0] === '%' || /^P#/i.test(s))) why = `csak a saját (#…) változóit használhatja, PLC-változót, adatblokkot és abszolút címet nem (${s}).`; };
    for (const sn of Object.keys(b.iface || {})) if (Array.isArray(b.iface[sn])) for (const v of b.iface[sn]) if (v && /"/.test(String(v.type || ''))) why = why || `a(z) ${v.name} típusa (${v.type}) a projekt saját adattípusa vagy FB-je.`;
    for (const n of b.networks || []) walk(n.root, (el) => {
      if (el.t === 'B' && el.k === 'CALL') { why = why || `más blokkot hív (${el.block}).`; return; }
      text(el.op); text(el.mem); text(el.pt);
      if (el.inst && String(el.inst).trim()[0] !== '#') why = why || `a(z) ${el.k} példánya nem a blokk saját Static változója (${el.inst}).`;
      Object.values(el.pins || {}).forEach(text);
    });
    return why;
  }
  // a projekt blokkjából leíróba tehető másolat
  function libBlockFrom(b) {
    const nets = cloneTree(b.networks || []);
    const strip = (n) => { delete n.id; (n.items || []).forEach(strip); (n.branches || []).forEach(strip); if (n.pinNets) Object.values(n.pinNets).forEach(strip); };
    // a forráspontok (tap) az elem-azonosítókra hivatkoznak: ha van ilyen, az azonosítók maradnak
    if (JSON.stringify(nets).indexOf('"tap":') < 0) for (const n of nets) { delete n.id; strip(n.root); }
    return { name: b.name, type: b.type, title: b.title || '', comment: b.comment || '', version: (b.lib && b.lib.version) || '1.0', lang: b.lang || 'LAD', iface: cloneTree(b.iface || {}), networks: nets };
  }
  // a leíró blokkja a PLC programjába: ha már bent van, azt adja vissza → { block, added }
  function addLibBlock(plc, tdd, name) {
    const def = (tdd.blocks || []).find((x) => x.name === name);
    if (!def) return null;
    const have = plc.blocks.find((b) => b.lib && b.lib.tdd === tdd.id && b.lib.name === name);
    if (have) return { block: have, added: false };
    const taken = (n) => plc.blocks.some((b) => b.name.toLowerCase() === n.toLowerCase()) || (plc.tags || []).some((t) => String(t.name || '').toLowerCase() === n.toLowerCase());
    let nm = def.name, no = 1; for (let k = 2; taken(nm); k++) nm = def.name + '_' + k;
    while (plc.blocks.some((b) => b.type === def.type && b.number === no)) no++;
    const b = cloneTree(def);
    delete b.version;
    Object.assign(b, { id: newId(), name: nm, number: no, lib: { tdd: tdd.id, name: def.name, version: def.version || '1.0' } });
    b.networks = b.networks.map((n) => Object.assign({ title: '', comment: '', label: '' }, n, { id: newId(), root: n.root.id ? n.root : ensureIds(n.root) }));
    plc.blocks.push(b);
    normalizeProject(plc);
    return { block: b, added: true };
  }

  // A PLC-hez kötött terepi eszközök fordítási környezete: Modbus-tételek + a hálózat szintű hibák
  function plcContext(sol, plc) {
    const fieldItems = [], fieldErrors = [], fieldScale = [], stations = [];
    if (!sol || !plc) return { fieldItems, fieldErrors, fieldScale, stations, hw: [] };
    const scaleUsed = new Map();
    const devs = fieldDevicesOf(sol, plc.id);
    const bus = Object.assign(modbusDefaults(plc.device.profile), plc.device.modbus || {});
    const slaves = new Map(), tcpLinks = [];
    for (const d of devs) {
      const tdd = findTdd(sol, d.tdd);
      if (!tdd) { fieldErrors.push({ device: d.id, msg: `${d.name}: hiányzik az eszközleíró (${d.tdd}) – telepítsd újra.` }); continue; }
      const sl = +d.slave, eth = d.conn === 'eth';
      if (eth) {
        const E = (msg) => fieldErrors.push({ device: d.id, msg: `${d.name}: ${msg}` });
        if (!tdd.iface.tcp) E('a leírója szerint nincs Ethernet-portja – RS485-re kösd.');
        if (!IPV4_RE.test(d.ip)) { E(d.ip ? `érvénytelen IP-cím (${d.ip}).` : 'nincs IP-címe.'); continue; }
        const other = sol.devices.find((x) => x !== d && usesIp(x) && x.ip === d.ip);
        if (other) E(`a(z) ${d.ip} IP-címet ${other.name} is használja.`);
        const why = ipReach(plc.device, d.ip); if (why) E(why.replace('a partner', 'az eszköz'));
      } else {
        if (!(sl >= 1 && sl <= 247)) fieldErrors.push({ device: d.id, msg: `${d.name}: a slave-cím 1…247 lehet.` });
        else if (slaves.has(sl)) fieldErrors.push({ device: d.id, msg: `${d.name}: a(z) ${sl}. slave-címet már ${slaves.get(sl)} használja – egy buszon minden eszköz címe különböző legyen.` });
        slaves.set(sl, d.name);
        if (tdd.iface.bauds.indexOf(+bus.baud) < 0) fieldErrors.push({ device: d.id, msg: `${d.name}: ${bus.baud} baudon nem tud kommunikálni (${tdd.iface.bauds.join(' / ')} baud) – állítsd át a busz sebességét a PLC RS485-portján.` });
        else if (tdd.iface.format !== (bus.format || '8N1')) fieldErrors.push({ device: d.id, warn: true, msg: `${d.name}: a leíró szerint ${tdd.iface.format} keretformátumot használ, a busz ${bus.format || '8N1'}.` });
        if (+d.baud && +d.baud !== +bus.baud) fieldErrors.push({ device: d.id, warn: true, msg: `${d.name}: az eszközön beállított sebesség (${d.baud}) eltér a buszétól (${bus.baud}).` });
      }
      if (tdd.station) {
        if (eth) {
          if (!HOST_RE.test(d.host || '')) fieldErrors.push({ device: d.id, msg: `${d.name}: érvénytelen eszköznév (${d.host || 'üres'}). Kisbetű, szám és kötőjel lehet benne, legfeljebb 32 karakter.` });
          const twin = sol.devices.find((x) => x !== d && x.type === 'mbdev' && x.conn === 'eth' && x.host && x.host === d.host);
          if (twin) fieldErrors.push({ device: d.id, msg: `${d.name}: a(z) „${d.host}” eszköznevet ${twin.name} is használja. A hálózaton minden állomás neve egyedi legyen.` });
        }
        stations.push({ dev: d.id, eth, unit: eth ? 0 : sl, ip: eth ? d.ip : '', host: eth ? d.host : '', pdu: stationPdu(d) });
      }
      const st = fieldStatusAddrs(d, tdd);
      const items = [];
      tddRequests(tdd).forEach((r, k) => {
        const base = parseAddress(r.write ? d.qAddr || '' : d.iAddr || '');
        if (!base) { if (k === 0 || r.write) fieldErrors.push({ device: d.id, msg: `${d.name}: nincs ${r.write ? 'kimeneti (%QW)' : 'bemeneti (%IW)'} kezdőcím.` }); return; }
        const it = { fc: r.fc, reg: r.reg, qty: r.qty, addr: `%${r.write ? 'Q' : 'I'}W${base.offset + r.off}` };
        if (eth) items.push(it); else fieldItems.push(Object.assign({ dev: d.id, devName: d.name, slave: sl, status: st[k], periodMs: d.periodMs || tdd.iface.pollMs }, it));
      });
      // név nélküli partner = terepi eszköz: a szimulátor és a Gyár az IP-címe alapján szolgálja ki
      if (items.length) tcpLinks.push({ dev: d.id, devName: d.name, ip: d.ip, host: '', unit: 1, status: st[0], periodMs: d.periodMs || tdd.iface.pollMs, items });
      // skálázott értékek (Real a %MD-ben)
      const sp = fieldScaledPoints(d, tdd);
      if (sp.length) {
        const sa = parseAddress(d.scaleAddr || '');
        if (!d.scaleAddr) fieldErrors.push({ device: d.id, warn: true, msg: `${d.name}: a skálázott értékeknek nincs címe (%MD…) – a skálázás nem fut (nincs szabad hely az M-területen).` });
        else if (!sa || sa.area !== AREA.M || sa.width !== 4) fieldErrors.push({ device: d.id, msg: `${d.name}: a skálázott értékek kezdőcíme %MD-cím legyen (most: ${d.scaleAddr}).` });
        else if (sa.offset + sp.length * 4 > AREA_SIZE[AREA.M]) fieldErrors.push({ device: d.id, msg: `${d.name}: a skálázott értékek kilógnak az M-területből (${AREA_SIZE[AREA.M]} bájt).` });
        else {
          let clash = '';
          for (let b = sa.offset; b < sa.offset + sp.length * 4; b++) { if (scaleUsed.has(b)) { clash = scaleUsed.get(b); break; } scaleUsed.set(b, d.name); }
          const own = new Set(fieldDeviceTags(sol, d).map((t) => t.name));
          const tagClash = !clash && (plc.tags || []).find((t) => { if (own.has(t.name)) return false; const a = parseAddress(t.addr); return a && a.area === AREA.M && a.offset < sa.offset + sp.length * 4 && a.offset + Math.max(1, a.width) > sa.offset; });
          const pm = programMBytes(plc); let progClash = -1;
          if (!clash && !tagClash) for (let b = sa.offset; b < sa.offset + sp.length * 4; b++) if (pm.has(b)) { progClash = b; break; }
          if (clash) fieldErrors.push({ device: d.id, msg: `${d.name}: a skálázott értékek címe (${d.scaleAddr}…) átfed ${clash} skálázott értékeivel.` });
          else if (tagClash) fieldErrors.push({ device: d.id, msg: `${d.name}: a skálázott értékek helye (${d.scaleAddr}, ${sp.length * 4} bájt) átfed a(z) "${tagClash.name}" PLC-változóval (${tagClash.addr}).` });
          else if (progClash >= 0) fieldErrors.push({ device: d.id, msg: `${d.name}: a skálázott értékek helye (${d.scaleAddr}, ${sp.length * 4} bájt) átfed a program által használt %MB${progClash} címmel.` });
          else for (const x of sp) {
            if (!x.addr) continue;
            if (!(x.mul > 0 || x.mul < 0)) { fieldErrors.push({ device: d.id, msg: `${d.name} – ${x.point.label}: a szorzó nem lehet 0.` }); continue; }
            fieldScale.push({ dev: d.id, devName: d.name, label: x.point.label, raw: x.addr, type: x.point.type, out: x.out, mul: x.mul, off: x.off });
          }
        }
      }
    }
    // HMI-panelek (0.4.2): RS485-ön a Modbus-tételek közé (fc 80), hálózaton a 'HMP1' függelékbe
    const panels = [];
    for (const d of panelsOf(sol, plc.id)) {
      if (d.conn === 'rtu') {
        const sl = +d.slave;
        if (!(sl >= 1 && sl <= 247)) fieldErrors.push({ device: d.id, msg: `${d.name}: a slave-cím 1…247 lehet.` });
        else if (slaves.has(sl)) fieldErrors.push({ device: d.id, msg: `${d.name}: a(z) ${sl}. slave-címet már ${slaves.get(sl)} használja – egy buszon minden eszköz címe különböző legyen.` });
        slaves.set(sl, d.name);
        fieldItems.push({ dev: d.id, devName: d.name, panel: true, hmi: d.hmi, slave: sl, fc: 80, reg: 0, qty: 1, addr: '', status: d.statusAddr, periodMs: d.periodMs });
      } else {
        const ip = String(d.ip || '').trim();
        if (ip && !IPV4_RE.test(ip)) fieldErrors.push({ device: d.id, msg: `${d.name}: érvénytelen IP-cím (${ip}).` });
        if (!ip && !/^[a-z0-9]([a-z0-9-]{0,23}[a-z0-9])?$/.test(d.host || '')) fieldErrors.push({ device: d.id, msg: `${d.name}: érvénytelen eszköznév (${d.host || 'üres'}) – kisbetű, szám, kötőjel, legfeljebb 25 karakter.` });
        panels.push({ dev: d.id, devName: d.name, hmi: d.hmi, ip, host: d.host || '', status: d.statusAddr, periodMs: d.periodMs });
      }
    }
    // PLC–PLC kapcsolatok (0.6.0): a hozzám (masterhez) kötött slave PLC-k átviteli területei
    for (const sp of linkSlavesOf(sol, plc.id)) {
      const L = mbLinkOf(sp.device), sv = mbServerOf(sp.device), nm = sp.device.name;
      const lr = linkRequests(sp);
      const E = (msg, warn) => fieldErrors.push({ device: sp.id, warn: !!warn, msg: `${nm}: ${msg}` });
      if (!lr.reqs.length) { E('nincs átviteli területe – add meg a Modbus-szerver területeit (a PLC Eszközkonfigurációjában, „Ipari kommunikáció”).'); continue; }
      const ia = parseAddress(L.iAddr || ''), qa = parseAddress(L.qAddr || '');
      if (lr.iBytes && (!ia || ia.area !== AREA.I)) { E('nincs bemeneti (%IW) kezdőcím a tőle jövő adatoknak.'); continue; }
      if (lr.qBytes && (!qa || qa.area !== AREA.Q)) { E('nincs kimeneti (%QW) kezdőcím a neki menő adatoknak.'); continue; }
      const items = lr.reqs.map((r) => ({ fc: r.fc, reg: r.reg, qty: r.qty, addr: `%${r.write ? 'Q' : 'I'}W${(r.write ? qa : ia).offset + r.off}` }));
      const per = Math.max(50, Math.min(60000, Math.round(+L.periodMs) || 200));
      if (L.conn === 'rtu') {
        if (!sv.rtu) E('az RS485-portja nincs eszköz (slave) szerepben – kapcsold be nála a TáltosBus-eszköz módot (Eszközkonfiguráció → Ipari kommunikáció).');
        const sl = +sv.unit;
        if (!(sl >= 1 && sl <= 247)) E('a slave-cím 1…247 lehet.');
        else if (slaves.has(sl)) E(`a(z) ${sl}. slave-címet már ${slaves.get(sl)} használja – egy buszon minden eszköz címe különböző legyen.`);
        slaves.set(sl, nm);
        for (const it of items) fieldItems.push(Object.assign({ dev: sp.id, devName: nm, link: true, slave: sl, status: L.statusAddr, periodMs: per }, it));
      } else {
        if (!sv.tcp) E('nincs bekapcsolva nála a TáltosNet-szerver (Modbus TCP) – Eszközkonfiguráció → Ipari kommunikáció.');
        // 0.10.0: a slave címe a projektben beállított IP-je (TIA-szerűen); régi projektben a kézi IP, végül a gépnév (mDNS)
        const ip = plcIpOf(sp.device) || String(L.ip || '').trim();
        if (ip && !IPV4_RE.test(ip)) { E(`érvénytelen IP-cím (${ip}).`); continue; }
        if (!ip) E(`az IP-címe nincs a projektben – a master a gépneve (${sp.device.host || hostNameFor(nm)}.local) alapján keresi. Állítsd be az IP-címét: Eszközkonfiguráció → TáltosNet-interfész.`, true);
        { const r = ipReach(plc.device, ip); if (r) E(r); }
        tcpLinks.push({ dev: sp.id, devName: nm, ip, host: sp.device.host || hostNameFor(nm), unit: +sv.unit || 1, status: L.statusAddr, periodMs: per, items });
      }
    }
    // PUT/GET kapcsolatok (a PLC kapcsolattáblája)
    const pgConns = [], ids = new Set();
    for (const c of (plc.device && plc.device.conns) || []) {
      const E = (m, warn) => fieldErrors.push({ conn: c.id, warn: !!warn, msg: `PUT/GET-kapcsolat ${connIdText(c.id)} („${c.name}”): ${m}` });
      const id = +c.id;
      if (!(id >= 1 && id <= 0xFFFF) || id !== Math.round(id)) { E('az azonosító (ID) 1…65535 lehet.'); continue; }
      if (ids.has(id)) { E('ez az azonosító (ID) kétszer szerepel.'); continue; }
      ids.add(id);
      const pp = c.partner ? plcById(sol, c.partner) : null;
      if (c.partner && !pp) { E('a partner PLC már nincs a projektben.'); continue; }
      if (pp === plc) { E('a partner nem lehet saját maga.'); continue; }
      let host = String(c.host || '').trim().toLowerCase(), unit = +c.unit || 1;
      const ip = c.conn === 'wifi' && !pp ? String(c.ip || '').trim() : '';
      let pip = ip;
      if (pp) {
        const ps = mbServerOf(pp.device);
        host = pp.device.host || hostNameFor(pp.device.name); unit = +ps.unit || 1;
        if (c.conn === 'wifi') { pip = plcIpOf(pp.device); if (!pip) E(`a partner (${pp.device.name}) IP-címe nincs a projektben – a gépneve (${host}.local) alapján keresi. Állítsd be az IP-címét: Eszközkonfiguráció → TáltosNet-interfész.`, true); }
        if (!ps.putget) E(`a partneren (${pp.device.name}) nincs engedélyezve a PUT/GET-hozzáférés – a kérések hibával (STATUS 2) térnek vissza.`, true);
        if (c.conn === 'rtu' && !ps.rtu) E(`a partneren (${pp.device.name}) nincs bekapcsolva a ${c.conn === 'rtu' ? 'TáltosBus-eszköz mód (RS485 slave)' : 'TáltosNet-szerver (Modbus TCP)'}.`, true);
      }
      if (c.conn === 'wifi') {
        if (pip && !IPV4_RE.test(pip)) { E(`érvénytelen IP-cím (${pip}).`); continue; }
        if (!pip && !/^[a-z0-9]([a-z0-9-]{0,23}[a-z0-9])?$/.test(host)) { E(`érvénytelen gépnév (${host || 'üres'}) – kisbetű, szám, kötőjel, legfeljebb 25 karakter.`); continue; }
        if (!pp && !pip) E('a partner IP-címe nincs megadva – a gépneve alapján (mDNS) keresi; ipari hálózaton IP-címet adj meg.', true);
        { const r = ipReach(plc.device, pip); if (r) E(r); }
      } else if (!(unit >= 1 && unit <= 247)) { E('a slave-cím 1…247 lehet.'); continue; }
      pgConns.push({ id, name: c.name, kind: c.conn === 'rtu' ? 1 : 0, unit, ip: pip, host: c.conn === 'wifi' ? host : '', tmo: 1000, partner: pp ? pp.id : null });
    }
    // TáltosNet-interfész a projektben (0.10.0): IP-ütközés és hálózatcím az alhálózaton belül
    for (const x of netIfSolErrors(sol, plc)) fieldErrors.push(Object.assign({ where: 'device', block: 'Eszközkonfiguráció', netIf: true }, x));
    return { fieldItems, fieldErrors, fieldScale, panels, tcpLinks, pgConns, stations, hw: hwConstsOf(sol, plc) };
  }
  // Szabad I/Q-terület a PLC-ben (kezdőcím-javaslat új eszköznek): a lábak, a kézi Modbus-tételek és a többi eszköz foglalása után
  function usedIoBytes(sol, plc, exceptDev) {
    const I = new Set(), Q = new Set();
    for (const p of plc.device.pins) { const a = parseAddress(p.addr); if (!a) continue; const set = a.area === AREA.I ? I : a.area === AREA.Q ? Q : null; if (!set) continue; set.add(a.offset); if (a.width === 2) set.add(a.offset + 1); }
    const m = plc.device.modbus;
    if (m && m.enabled) for (const it of m.items || []) {
      const a = parseAddress(it.addr || ''), q = +it.fc === 6 ? 1 : +it.qty || 1;
      if (a) for (let b = 0; b < q * 2; b++) (a.area === AREA.Q ? Q : I).add(a.offset + b);
      const sa = parseAddress(it.status || ''); if (sa) I.add(sa.offset);
    }
    for (const d of fieldDevicesOf(sol, plc.id)) {
      if (d === exceptDev) continue;
      const tdd = findTdd(sol, d.tdd); if (!tdd) continue;
      const sz = tddIoSize(tdd), nst = fieldStatusCount(d, tdd), ia = parseAddress(d.iAddr || ''), qa = parseAddress(d.qAddr || ''), sa = parseAddress(d.statusAddr || '');
      if (ia) for (let b = 0; b < sz.iBytes; b++) I.add(ia.offset + b);
      if (qa) for (let b = 0; b < sz.qBytes; b++) Q.add(qa.offset + b);
      if (sa) for (let b = 0; b < nst; b++) I.add(sa.offset + b);
    }
    for (const d of panelsOf(sol, plc.id)) { if (d === exceptDev) continue; const sa = parseAddress(d.statusAddr || ''); if (sa && sa.area === AREA.I) I.add(sa.offset); }
    // PLC–PLC kapcsolatok (0.6.0): a slave PLC-k átviteli területei a master I/Q-területén, és a saját szerver állapotbájtja
    for (const sp of linkSlavesOf(sol, plc.id)) {
      if (sp === exceptDev) continue;
      const L = sp.device.mbLink, sz = linkRequests(sp), ia = parseAddress(L.iAddr || ''), qa = parseAddress(L.qAddr || ''), sa = parseAddress(L.statusAddr || '');
      if (ia) for (let b = 0; b < sz.iBytes; b++) I.add(ia.offset + b);
      if (qa) for (let b = 0; b < sz.qBytes; b++) Q.add(qa.offset + b);
      if (sa) I.add(sa.offset);
    }
    const sv = mbServerOf(plc.device);
    if ((sv.tcp || sv.rtu) && exceptDev !== 'server') { const sa = parseAddress(sv.statusAddr || ''); if (sa && sa.area === AREA.I) I.add(sa.offset); }
    return { I, Q };
  }
  function freeRun(set, n, from, step) { for (let o = from; o + n <= 64; o += step) { let ok = true; for (let b = o; b < o + n; b++) if (set.has(b)) { ok = false; break; } if (ok) return o; } return -1; }
  // Címkiosztás (mint a TIA I/O-címei): adat %IW20-tól, állapot %IB40-től, írás %QW10-től – az első szabad helyre
  // A PLC programjában közvetlen címmel (%M…) használt M-bájtok
  function programMBytes(plc) {
    const used = new Set();
    for (const b of plc.blocks || []) for (const n of b.networks || []) walk(n.root, (el) => {
      for (const t of [el.op, el.mem].concat(Object.values(el.pins || {}))) {
        const a = t && /^%M/i.test(String(t).trim()) ? parseAddress(String(t).trim()) : null;
        if (a && a.area === AREA.M) for (let i = 0; i < Math.max(1, a.width); i++) used.add(a.offset + i);
      }
    });
    return used;
  }
  // ------------------------------------------------------------------
  // Kereszthivatkozások és kiosztási lista (Studio 0.11.0, TIA: Cross-references / Assignment list)
  //  crossRefs(plc, compiled) → [{ key, name, addr, area, offset, bit, size, type, block, blockId, blockType, net, elem,
  //  access: 'R' | 'W' | 'RW', as: az operandus szövege, kind: 'mem' | 'inst' | 'block' }]
  //  A key azonos memóriacímre (és ugyanarra a példányra / blokkra) azonos – így a lista objektumonként csoportosítható.
  // ------------------------------------------------------------------
  const XREF_SKIP_TYPES = { Label: 1, Ptr: 1 };
  function xrefKey(o) {
    if (!o || o.kind !== 'mem') return null;
    const sz = TYPE_SIZE[o.type] || 0;
    return `${o.area}:${o.offset}:${sz ? '-' : o.bit}:${sz}`;
  }
  function xrefAddrText(o) {
    if (o.addr) return o.addr;
    const L = AREA_LETTER[o.area];
    if (!L) return '';
    const sz = TYPE_SIZE[o.type] || 0;
    return sz ? `%${L}${{ 1: 'B', 2: 'W', 4: 'D' }[sz]}${o.offset}` : `%${L}${o.offset}.${o.bit}`;
  }
  function crossRefs(plc, compiled) {
    const out = [];
    if (!plc) return out;
    const c = compiled || {};
    const base = c.symCtx || { map: buildSymbols(plc.tags).map, dbs: new Map(), dbByNum: new Map() };
    const byName = new Map();
    for (const b of plc.blocks || []) byName.set(String(b.name).toLowerCase(), b);
    const tagByAddr = new Map();
    for (const t of plc.tags || []) { const a = parseAddress(t.addr); if (a && t.name) tagByAddr.set(a.text.toUpperCase(), t.name); }
    for (const b of plc.blocks || []) {
      if (b.type === 'DB' || !b.networks) continue;
      const ifc = c.ifaces && c.ifaces[b.id];
      const ctx = Object.assign({}, base, { locals: ifc ? ifc.locals : new Map(), insts: (ifc && ifc.insts) || base.insts });
      b.networks.forEach((net, ni) => {
        const add = (text, access, elem, extra) => {
          const s = String(text == null ? '' : text).trim();
          if (!s) return;
          const o = parseOperand(s, ctx);
          if (o.error || o.kind !== 'mem') return;
          const addr = xrefAddrText(o);
          const name = o.sym || (o.tag ? '"' + o.tag + '"' : '') || (tagByAddr.has(addr.toUpperCase()) ? '"' + tagByAddr.get(addr.toUpperCase()) + '"' : '');
          const key = o.dyn ? 'dyn:' + (o.sym || s) : xrefKey(o);
          out.push(Object.assign({ key, kind: 'mem', name: name || addr, addr: o.local ? '' : addr, area: o.area, offset: o.offset, bit: o.bit, size: TYPE_SIZE[o.type] || 0,
            type: TYPE_NAME[o.type] || '', local: !!o.local, block: b.name, blockId: b.id, blockType: b.type, blockNum: b.number, net: ni, netId: net.id, elem: elem.id, access, as: s }, extra || {}));
          // dinamikus tömbindex: az index változóját olvassa
          if (o.dyn && o.index && o.index.kind === 'mem') add(o.index.sym || (o.index.tag ? '"' + o.index.tag + '"' : o.index.addr), 'R', elem);
        };
        const addInst = (name, access, elem, what) => {
          const s = String(name || '').trim();
          if (!s) return;
          out.push({ key: 'inst:' + b.id + ':' + s.toLowerCase(), kind: 'inst', name: '"' + s.replace(/^"|"$/g, '') + '"', addr: '', type: what || '', block: b.name, blockId: b.id, blockType: b.type, blockNum: b.number, net: ni, netId: net.id, elem: elem.id, access, as: s });
        };
        walk(net.root, (el) => {
          if (el.t === 'C') {
            add(el.op, 'R', el);
            if (el.k === 'P' || el.k === 'N') add(el.mem, 'RW', el);
          } else if (el.t === 'O') {
            const cd = COILS[el.k] || {};
            if (cd.timer) { addInst(el.inst, 'RW', el, el.k); add(el.pt, 'R', el); return; }
            if (cd.timerRef) { addInst(el.inst, 'W', el, 'RT'); return; }
            if (cd.label || cd.noOp) return;
            add(el.op, 'W', el);
            if (el.k === 'P' || el.k === 'N') add(el.mem, 'RW', el);
          } else if (el.t === 'B') {
            const pins = el.pins || {};
            if (el.k === 'CALL') {
              const cb = byName.get(String(el.block || '').toLowerCase());
              if (cb) out.push({ key: 'block:' + cb.id, kind: 'block', name: `${cb.name} [${cb.type}${cb.number}]`, addr: '', type: cb.type, block: b.name, blockId: b.id, blockType: b.type, blockNum: b.number, net: ni, netId: net.id, elem: el.id, access: 'call', as: cb.name });
              if (el.inst) {
                const idb = byName.get(String(el.inst).replace(/^"|"$/g, '').toLowerCase());
                if (idb) out.push({ key: 'block:' + idb.id, kind: 'block', name: `${idb.name} [DB${idb.number}]`, addr: '', type: 'DB', block: b.name, blockId: b.id, blockType: b.type, blockNum: b.number, net: ni, netId: net.id, elem: el.id, access: 'RW', as: el.inst });
              }
              const ifx = (cb && cb.iface) || {};
              const dir = {};
              for (const v of ifx.Input || []) if (v && v.name) dir[v.name] = 'R';
              for (const v of ifx.Output || []) if (v && v.name) dir[v.name] = 'W';
              for (const v of ifx.InOut || []) if (v && v.name) dir[v.name] = 'RW';
              dir.Ret_Val = 'W';
              for (const k of Object.keys(pins)) add(pins[k], dir[k] || 'R', el);
              return;
            }
            const d = boxDefOf(el);
            if (!d) return;
            if (d.inst) addInst(el.inst, 'RW', el, el.k);
            if (d.top) add(pins[d.top.n], el.k === 'SR' || el.k === 'RS' ? 'W' : 'R', el);
            if (d.bottom) add(pins[d.bottom.n], 'RW', el);
            for (const p of d.in || []) if (!XREF_SKIP_TYPES[p.t] && !(el.pinNets && el.pinNets[p.n])) add(pins[p.n], 'R', el);
            for (const p of d.out || []) if (!XREF_SKIP_TYPES[p.t]) add(pins[p.n], p.inout ? 'RW' : 'W', el);
            if (d.dp && !/^P#/i.test(String(pins.RECORD || '').trim())) add(pins.RECORD, el.k === 'DPRD_DAT' ? 'W' : 'R', el);
            if (d.remote) for (const p of d.in || []) if (/^(RD|SD)_\d+$/.test(p.n)) { const t = String(pins[p.n] || '').trim(); if (t && !/^P#/i.test(t)) add(t, p.n.startsWith('RD') ? 'W' : 'R', el); }
          }
        });
      });
    }
    return out;
  }
  // Kiosztási lista: I/Q/M bájtonként és bitenként, ki használja (program, PLC-változó, rendszer-/órajel-memória)
  //  → { I: Map(bájt → { bits: [8 × { r, w }], byte: { r, w, sizes: Set }, tags: [név] }), Q, M }
  function assignmentList(plc, compiled) {
    const res = { I: new Map(), Q: new Map(), M: new Map() };
    const letter = { [AREA.I]: 'I', [AREA.Q]: 'Q', [AREA.M]: 'M' };
    const cell = (L, off) => {
      const m = res[L];
      if (!m.has(off)) m.set(off, { bits: Array.from({ length: 8 }, () => ({ r: false, w: false })), byte: { r: false, w: false, sizes: new Set() }, tags: [], sys: '' });
      return m.get(off);
    };
    for (const x of crossRefs(plc, compiled)) {
      if (x.kind !== 'mem' || x.local || !letter[x.area] || String(x.key).startsWith('dyn:')) continue;
      const L = letter[x.area];
      const r = x.access !== 'W', w = x.access !== 'R';
      if (!x.size) { const c = cell(L, x.offset).bits[x.bit]; c.r = c.r || r; c.w = c.w || w; continue; }
      for (let i = 0; i < x.size; i++) { const c = cell(L, x.offset + i).byte; c.r = c.r || r; c.w = c.w || w; c.sizes.add(x.size); }
    }
    for (const t of plc.tags || []) {
      const a = parseAddress(t.addr);
      if (!a || !letter[a.area] || !t.name) continue;
      for (let i = 0; i < Math.max(1, a.width); i++) cell(letter[a.area], a.offset + i).tags.push(t.name);
    }
    const dv = plc.device || {};
    if (dv.sysMem && dv.sysMem.enabled) cell('M', dv.sysMem.byte | 0).sys = 'Rendszermemória';
    if (dv.clockMem && dv.clockMem.enabled) cell('M', dv.clockMem.byte | 0).sys = 'Órajel-memória';
    return res;
  }
  const scaleCount = (dev, tdd) => fieldPointAddrs(dev, tdd).filter((x) => x.area === 'I' && fieldScaleOf(dev, x.point).on).length;
  // A skálázott értékek elől foglalt M-bájtok: PLC-változók (a saját skálázott változók kivételével), a program közvetlen
  // M-címei, a rendszer-/órajel-bájt, a remanens M-terület (a valós érték minden ciklusban frissül – ne koptassa a flash-t)
  // és a többi eszköz skálázott értékei
  function scaleUsedBytes(sol, plc, dev) {
    const used = programMBytes(plc);
    const own = new Set(fieldDeviceTags(sol, dev).map((t) => t.name));   // a saját változókat a szinkron úgyis átírja
    for (const t of plc.tags) { if (own.has(t.name)) continue; const a = parseAddress(t.addr); if (a && a.area === AREA.M) for (let i = 0; i < Math.max(1, a.width); i++) used.add(a.offset + i); }
    const dv = plc.device || {};
    for (const m of [dv.sysMem, dv.clockMem]) if (m && m.enabled) used.add(m.byte | 0);
    for (let b = 0; b < Math.min(AREA_SIZE[AREA.M], dv.retainM | 0); b++) used.add(b);
    for (const o of fieldDevicesOf(sol, plc.id)) {
      if (o === dev) continue;
      const ot = findTdd(sol, o.tdd), oa = parseAddress(o.scaleAddr || '');
      if (!ot || !oa || oa.area !== AREA.M) continue;
      for (let b = oa.offset; b < oa.offset + scaleCount(o, ot) * 4; b++) used.add(b);
    }
    return used;
  }
  // a jelenlegi hely jó-e (kiosztva, %MD, belefér, semmivel nem ütközik)
  function scaleAreaFree(sol, plc, dev) {
    const tdd = findTdd(sol, dev.tdd); if (!tdd) return true;
    const n = scaleCount(dev, tdd); if (!n) return !dev.scaleAddr;
    const a = parseAddress(dev.scaleAddr || '');
    if (!a || a.area !== AREA.M || a.width !== 4 || a.offset + n * 4 > AREA_SIZE[AREA.M]) return false;
    const used = scaleUsedBytes(sol, plc, dev);
    for (let b = a.offset; b < a.offset + n * 4; b++) if (used.has(b)) return false;
    return true;
  }
  // A skálázott értékek helye: az első szabad, 4 bájtos határra eső %MD-tartomány (lásd scaleUsedBytes)
  function assignScaleAddr(sol, plc, dev) {
    const tdd = findTdd(sol, dev.tdd);
    if (!tdd) return false;
    const n = scaleCount(dev, tdd);
    if (!n) { dev.scaleAddr = ''; return true; }
    const used = scaleUsedBytes(sol, plc, dev);
    for (let o = 0; o + n * 4 <= AREA_SIZE[AREA.M]; o += 4) {
      let ok = true; for (let b = o; b < o + n * 4; b++) if (used.has(b)) { ok = false; break; }
      if (ok) { dev.scaleAddr = '%MD' + o; return true; }
    }
    dev.scaleAddr = '';
    return false;
  }
  // Automatikus címzés (0.5.5): a PLC-hez kötött eszközök közül, amelyiknek nincs helye vagy a helye ütközik, új helyet kap.
  // Visszaadja a módosult eszközöket ({ dev, from, to }).
  function autoScaleAddrs(sol, plc) {
    const changed = [];
    for (const d of fieldDevicesOf(sol, plc.id)) {
      if ((d.scaleFix && d.scaleAddr) || scaleAreaFree(sol, plc, d)) continue;   // „Fix cím” (haladó): nem mozdítjuk
      const from = d.scaleAddr || '';
      assignScaleAddr(sol, plc, d);
      if ((d.scaleAddr || '') !== from) changed.push({ dev: d, from, to: d.scaleAddr });
    }
    return changed;
  }
  // Rendszer- és órajel-memória PLC-változói (név, típus, bit | null = bájt, megjegyzés)
  const sysTagDefs = (kind) => kind === 'sys'
    ? [['System_Byte', 'Byte', null, 'Rendszermemória-bájt']].concat(SYS_BITS.map(([n, c], i) => [n, 'Bool', i, c]))
    : [['Clock_Byte', 'Byte', null, 'Órajel-memória-bájt']].concat(CLOCK_BITS.map((n, i) => [n, 'Bool', i, `Órajel ${n.slice(6)} (${CLOCK_PERIODS[i]} ms periódus, 50%)`]));
  function setSysTagsOf(plc, kind, byte) {
    for (const [name, type, bit, comment] of sysTagDefs(kind)) {
      const addr = bit === null ? '%MB' + byte : `%M${byte}.${bit}`;
      const t = plc.tags.find((x) => x.name === name);
      if (t) { t.addr = addr; t.type = type; } else plc.tags.push({ name, type, addr, comment });
    }
  }
  // Rendszerváltozó-e (a bekapcsolt rendszer-/órajel-memória egy bitje vagy bájtja a jelenlegi címén) – a Studio ezeket
  // a változótáblában elrejti, csak az operandus-választóban mutatja (Studio 0.6.7, a felhasználó kérésére)
  function isSysTag(plc, t) {
    const dv = (plc && plc.device) || {};
    for (const [kind, cfg] of [['sys', dv.sysMem], ['clk', dv.clockMem]]) {
      if (!cfg || !cfg.enabled || !t) continue;
      const def = sysTagDefs(kind).find((x) => x[0] === t.name);
      if (def && t.addr === (def[2] === null ? '%MB' + (cfg.byte | 0) : `%M${cfg.byte | 0}.${def[2]}`)) return true;
    }
    return false;
  }
  // A rendszer-/órajel-bájt elől foglalt M-bájtok: más PLC-változók, a program közvetlen M-címei (a rendszerbájt saját
  // bitjeinek olvasása kivételével), a másik rendszerbájt és a skálázott értékek
  function sysUsedBytes(sol, plc, kind) {
    const dv = plc.device || {}, cfg = kind === 'sys' ? dv.sysMem : dv.clockMem, other = kind === 'sys' ? dv.clockMem : dv.sysMem;
    const own = new Set(sysTagDefs(kind).map((x) => x[0]));
    const used = programMBytes(plc);
    if (cfg) used.delete(cfg.byte | 0);
    for (const t of plc.tags) { if (own.has(t.name)) continue; const a = parseAddress(t.addr); if (a && a.area === AREA.M) for (let i = 0; i < Math.max(1, a.width); i++) used.add(a.offset + i); }
    if (other && other.enabled) used.add(other.byte | 0);
    for (const o of fieldDevicesOf(sol, plc.id)) {
      const ot = findTdd(sol, o.tdd), oa = parseAddress(o.scaleAddr || '');
      if (ot && oa && oa.area === AREA.M) for (let b = oa.offset; b < oa.offset + scaleCount(o, ot) * 4; b++) used.add(b);
    }
    return used;
  }
  // az első szabad bájt a rendszer-/órajel-memóriának (az ipari alapértékkel kezdve: MB1 / MB0)
  function freeSysByte(sol, plc, kind) {
    const used = sysUsedBytes(sol, plc, kind), pref = kind === 'sys' ? 1 : 0;
    if (!used.has(pref)) return pref;
    for (let b = 0; b < AREA_SIZE[AREA.M]; b++) if (!used.has(b)) return b;
    return -1;
  }
  // a terepi eszköz I/Q/állapot-címei ütköznek-e (lábak, kézi Modbus-tételek, más eszközök), vagy hiányoznak-e
  function fieldIoFree(sol, plc, dev) {
    const tdd = findTdd(sol, dev.tdd); if (!tdd) return true;
    const sz = tddIoSize(tdd), u = usedIoBytes(sol, plc, dev);
    const chk = (addr, n, set, area) => { if (!n) return true; const a = parseAddress(addr || ''); if (!a || a.area !== area || a.offset + n > 64) return false; for (let b = a.offset; b < a.offset + n; b++) if (set.has(b)) return false; for (let b = a.offset; b < a.offset + n; b++) set.add(b); return true; };
    return chk(dev.iAddr, sz.iBytes, u.I, AREA.I) && chk(dev.statusAddr, fieldStatusCount(dev, tdd), u.I, AREA.I) && chk(dev.qAddr, sz.qBytes, u.Q, AREA.Q);
  }
  // Egy eszköz I/Q/állapot-címei (o: iAddr, qAddr, statusAddr, statusFix): ni / nq / nst bájt; u: a többiek foglalása.
  // A hiányzó címet mindig kiosztja; az ütköző I/Q-t csak all (automatikus címkiosztás) mellett, az ütköző állapotbájtot,
  // ha nincs rögzítve. A kézi (ütköző) I-cím bájtjait is foglaltnak veszi, hogy az állapotbájt ne kerüljön rájuk.
  function ioAuto(o, ni, nq, nst, u, all) {
    const fits = (addr, n, set, area) => { const a = parseAddress(addr || ''); if (!a || a.area !== area || a.offset + n > 64) return -1; for (let b = a.offset; b < a.offset + n; b++) if (set.has(b)) return -1; return a.offset; };
    const take = (set, a, n) => { for (let b = a; b < a + n; b++) set.add(b); };
    const one = (key, n, set, area, from, step, pre) => {
      if (!n) { o[key] = ''; return; }
      let a = fits(o[key], n, set, area);
      if (a < 0 && (pre === 'move' || !o[key])) {
        a = freeRun(set, n, from, step); if (a < 0 && step === 1) a = freeRun(set, n, 0, 1);
        o[key] = a >= 0 ? `%${area === AREA.I ? 'I' : 'Q'}${step === 2 ? 'W' : 'B'}${a}` : '';
      }
      if (a < 0) { const p = parseAddress(o[key] || ''); if (p && p.area === area) a = p.offset; }
      if (a >= 0) take(set, a, n);
    };
    one('iAddr', ni, u.I, AREA.I, 20, 2, all ? 'move' : '');
    one('qAddr', nq, u.Q, AREA.Q, 10, 2, all ? 'move' : '');
    if (nst) one('statusAddr', nst, u.I, AREA.I, 40, 1, o.statusFix ? '' : 'move');
  }
  // Automatikus címzés (Studio 0.5.5, TIA-szerűen): a Studio által kiosztott rendszercímek – rendszer-/órajel-bájt, a terepi
  // eszközök I/Q/állapot-címei és skálázott értékei – ütközéskor (vagy ha hiányoznak) magától az első szabad helyre kerülnek.
  // A rendszerbájt PLC-változóit itt frissíti; a terepi eszközökét a hívó (a változó-szinkron a UI-ban van).
  // Visszaad: [{ kind: 'sys'|'clk'|'io'|'scale', dev?, from, to }]
  function autoAddrs(sol, plc) {
    const out = [], dv = plc.device || {};
    for (const kind of ['sys', 'clk']) {
      const cfg = kind === 'sys' ? dv.sysMem : dv.clockMem;
      if (!cfg || !cfg.enabled || cfg.fixed) continue;   // „Fix cím”: a felhasználó adta, nem mozdítjuk
      const b = cfg.byte | 0;
      if (b >= 0 && b < AREA_SIZE[AREA.M] && !sysUsedBytes(sol, plc, kind).has(b)) continue;
      const nb = freeSysByte(sol, plc, kind);
      if (nb < 0 || nb === b) continue;
      cfg.byte = nb; setSysTagsOf(plc, kind, nb);
      out.push({ kind, from: '%MB' + b, to: '%MB' + nb });
    }
    // Studio 0.6.3 (a felhasználó kérésére): az eszközök I/Q-kezdőcíme alapból kézi – a Studio csak a hiányzót tölti ki, és
    // csak „Automatikus címkiosztás” (autoAddr) mellett mozdítja ütközéskor; az állapotbájt rendszercím: magától kerül szabad
    // helyre, kivéve, ha a haladó beállításokban rögzítették (statusFix). Az ütköző kézi címet a fordító jelzi.
    const ioTxt = (o) => [o.iAddr, o.qAddr, o.statusAddr].filter(Boolean).join(', ');
    for (const d of fieldDevicesOf(sol, plc.id)) {
      const tdd = findTdd(sol, d.tdd); if (!tdd) continue;
      const sz = tddIoSize(tdd), from = ioTxt(d);
      ioAuto(d, sz.iBytes, sz.qBytes, fieldStatusCount(d, tdd), usedIoBytes(sol, plc, d), !!d.autoAddr);
      const to = ioTxt(d);
      if (to !== from) out.push({ kind: 'io', dev: d, from, to });
    }
    for (const d of panelsOf(sol, plc.id)) {
      const from = d.statusAddr || '';
      ioAuto(d, 0, 0, 1, usedIoBytes(sol, plc, d), false);
      if ((d.statusAddr || '') !== from) out.push({ kind: 'io', dev: d, from, to: d.statusAddr });
    }
    for (const sp of linkSlavesOf(sol, plc.id)) {
      const L = sp.device.mbLink, sz = linkRequests(sp), from = ioTxt(L);
      ioAuto(L, sz.iBytes, sz.qBytes, 1, usedIoBytes(sol, plc, sp), !!L.autoAddr);
      const to = ioTxt(L);
      if (to !== from) out.push({ kind: 'io', dev: sp, link: true, from, to });
    }
    for (const ch of autoScaleAddrs(sol, plc)) out.push(Object.assign({ kind: 'scale' }, ch));
    return out;
  }
  function assignFieldAddrs(sol, plc, dev) {
    const tdd = findTdd(sol, dev.tdd);
    if (!tdd) return false;
    const sz = tddIoSize(tdd), u = usedIoBytes(sol, plc, dev);
    const i = sz.iBytes ? freeRun(u.I, sz.iBytes, 20, 2) : -1;
    if (sz.iBytes) { if (i < 0) return false; for (let b = i; b < i + sz.iBytes; b++) u.I.add(b); dev.iAddr = '%IW' + i; } else dev.iAddr = '';
    const nst = fieldStatusCount(dev, tdd);
    let st = freeRun(u.I, nst, 40, 1); if (st < 0) st = freeRun(u.I, nst, 0, 1);
    dev.statusAddr = st >= 0 ? '%IB' + st : '';
    const q = sz.qBytes ? freeRun(u.Q, sz.qBytes, 10, 2) : -1;
    dev.qAddr = sz.qBytes && q >= 0 ? '%QW' + q : '';
    assignScaleAddr(sol, plc, dev);
    return true;
  }
  function stationInit(d, old) {
    const fresh = !d.phys || typeof d.phys !== 'object';
    if (d.hostAuto === undefined) d.hostAuto = true;
    if (!d.host) d.host = stationNameFor(d.name);
    if (fresh) d.phys = { mac: macOf(d.id), name: old ? d.host : '' };
    d.host = String(d.host); d.phys.mac = d.phys.mac || macOf(d.id); d.phys.name = String(d.phys.name || '');
    d.station = stationOf(d);
    return d;
  }
  function createFieldDevice(sol, tdd, name) {
    const d = { type: 'mbdev', id: newId(), name: name || uniqueDeviceName(sol, tdd.model.replace(/[^A-Za-z0-9_]/g, '_')), tdd: tdd.id,
      master: null, conn: 'rtu', ip: '', slave: tdd.iface.slave, periodMs: tdd.iface.pollMs, iAddr: '', qAddr: '', statusAddr: '', scaleAddr: '', scaling: {}, pos: null };
    return tdd.station ? stationInit(d, false) : d;
  }
  // A terepi eszköz PLC-változói (név_adatpont), a leíró szorzójával és mértékegységével a megjegyzésben
  function fieldDeviceTags(sol, dev) {
    const tdd = findTdd(sol, dev.tdd); if (!tdd) return [];
    const base = dev.name.replace(/[^A-Za-z0-9_]/g, '_');
    const scaled = new Map(fieldScaledPoints(dev, tdd).filter((x) => x.out).map((x) => [x.index, x]));
    const hu = (v) => String(v).replace('.', ',');
    const tags = [], mb = dev.conn === 'eth' ? 'Modbus TCP, ' + (dev.ip || '?') : 'Modbus ' + dev.slave;
    fieldPointAddrs(dev, tdd).filter((x) => x.addr).forEach((x) => {
      const pt = x.point, s = scaled.get(x.index);
      if (s) {
        tags.push({ name: `${base}_${pt.name}`, type: 'Real', addr: s.out, comment: `${dev.name} (${mb}) – ${pt.label}${pt.unit ? ' [' + pt.unit + ']' : ''}, skálázva: nyers × ${hu(s.mul)}${s.off ? (s.off < 0 ? ' − ' + hu(-s.off) : ' + ' + hu(s.off)) : ''}` });
        tags.push({ name: `${base}_${pt.name}_Nyers`, type: pt.type, addr: x.addr, comment: `${dev.name} (${mb}) – ${pt.label}, nyers regiszterérték${pt.comment ? ': ' + pt.comment : ''}` });
        return;
      }
      const sc = pt.scale !== 1 ? ` ×${hu(pt.scale)}` : '';
      tags.push({ name: `${base}_${pt.name}`, type: pt.type, addr: x.addr, comment: `${dev.name} (${mb}) – ${pt.label}${pt.unit || sc ? ' [' + (sc ? 'érték' + sc + ' ' : '') + (pt.unit || '') + ']' : ''}${pt.comment ? ': ' + pt.comment : ''}`.replace(/\s+\]/, ']') });
      // bitenként Bool-változó (a regiszter magas bájtja az első bájt, mint az S7-nél): %In.0 … %In.7, %I(n+1).0 …
      if (Array.isArray(pt.bits) && pt.type === 'Word') {
        const a = parseAddress(x.addr);
        if (a) pt.bits.forEach((bn, k) => { if (bn) tags.push({ name: `${base}_${bn}`, type: 'Bool', addr: `%${x.area}${a.offset + (k >> 3)}.${k & 7}`, comment: `${dev.name} (${mb}) – ${pt.label}: ${k}. bit` }); });
      }
    });
    fieldStatusAddrs(dev, tdd).forEach((a, k, all) => { if (a) tags.push({ name: `${base}_Allapot${all.length > 1 ? '_' + (k + 1) : ''}`, type: 'Byte', addr: a, comment: `${dev.name}: Modbus-állapot – 0 = rendben, 1 = nem válaszol, 2 = hibás keret, 16#8x = kivétel, 16#FF = még nincs adat` }); });
    return tags;
  }
  // Mintakeret (oktatáshoz): a kérés bájtjai CRC-vel, hexában
  function modbusFrameHex(slave, fc, reg, qtyOrVal) {
    const b = [slave & 0xFF, fc & 0xFF, (reg >> 8) & 0xFF, reg & 0xFF, (qtyOrVal >> 8) & 0xFF, qtyOrVal & 0xFF];
    let c = 0xFFFF;
    for (const x of b) { c ^= x; for (let k = 0; k < 8; k++) c = (c & 1) ? (c >> 1) ^ 0xA001 : c >> 1; }
    b.push(c & 0xFF, c >> 8);
    return b.map((x) => x.toString(16).toUpperCase().padStart(2, '0')).join(' ');
  }

  // ------------------------------------------------------------------
  // Eszközök közti kommunikáció (Studio 0.6.0, fw 0.5.0) – TáltosBus (RS485, Modbus RTU) és TáltosNet (WiFi/Ethernet,
  // Modbus TCP). Ipari analógia (belső leírás): TáltosBus ≈ PROFIBUS, TáltosNet ≈ PROFINET.
  //  1. Modbus-szerver a PLC-n (MB_SLAVE-szerűen): a PLC eszközként (slave) válaszol – RS485-ön, ha a portja „eszköz” szerepben
  //     van, és/vagy hálózaton (Modbus TCP, 502-es port). A regisztertérképet az átviteli területek adják (mint a PROFINET
  //     I-eszköz transfer areái): mindegyik egy helyi M/DB-tartomány; 'out' = a PLC adja (a master olvassa: 03/04),
  //     'in' = a PLC kapja (a master írja: 06/16, visszaolvasni is lehet). A regisztercímek 0-tól, sorban folytonosak.
  //  2. PLC–PLC kapcsolat (master–slave): a slave PLC tulajdonsága (`device.mbLink`, mint a terepi eszközöké): melyik PLC a
  //     master, TáltosBuson vagy TáltosNeten, frissítési idő; a master a területeket az I/Q-területén kapja (%IW ← out,
  //     %QW → in), állapotbájttal és felügyeleti idővel (3 × frissítési idő).
  //  3. PUT/GET: GET/PUT utasítás a programban; az ID a PLC kapcsolattáblájából (`device.conns`), a távoli memória
  //     közvetlen címmel (P#DB1.DBX0.0 BYTE 10). Átvitel: Modbus felhasználói funkciókód (65 olvasás, 66 írás). A partneren
  //     külön engedélyezni kell („PUT/GET-hozzáférés”), és távolról csak M és DB írható.
  // ------------------------------------------------------------------
  const MB_TCP_PORT = 502;
  const FC_GET = 65, FC_PUT = 66;
  const PG_MAX_LEN = 222, PG_MAX_JOBS = 8, PG_MAX_CONNS = 8;
  // A GET/PUT legnagyobb hasznos adathossza (bájt, az összes területpár együtt) a területpárok száma szerint – az ipari
  // kézikönyv kis CPU-ra vonatkozó táblázata (240 bájtos adatblokk): GET 222/218/214/210, PUT 212/196/180/164; minden
  // páratlan hosszú terület egy bájttal csökkenti (Studio 0.10.7, fw 0.9.1 – előtte 200 bájt összesen).
  const PG_USER_MAX = { GET: [222, 218, 214, 210], PUT: [212, 196, 180, 164] };
  function pgUserMax(isGet, lens) {
    const n = Math.max(1, Math.min(4, lens.length));
    return PG_USER_MAX[isGet ? 'GET' : 'PUT'][n - 1] - lens.filter((l) => l % 2).length;
  }
  const MBS_MAX_AREAS = 16, MBS_MAX_WORDS = 120, MBT_MAX_PARTNERS = 4, MBT_MAX_ITEMS = 16;
  // Modbus TCP-partnerek és kérések: a valódi firmware kerete, ill. a szimulált PLC-é
  const mbtLimits = (dev) => (isVirtual(dev) ? [16, 64] : [MBT_MAX_PARTNERS, MBT_MAX_ITEMS]);
  const COMM_KINDS = { rtu: 'TáltosBus (RS485 – Modbus RTU)', wifi: 'TáltosNet (Ethernet / WiFi – Modbus TCP)' };
  // GET/PUT STATUS (Word): 0 = rendben; 1.. = hibakód; 16#80|kód = a partner Modbus-kivétele
  const PG_STATUS = {
    0: 'rendben', 1: 'a partner nem válaszol (időtúllépés)', 2: 'hibás válaszkeret', 3: 'nincs ilyen kapcsolat (ID), vagy nincs hálózat',
    4: 'a partner nem engedélyezi a PUT/GET-hozzáférést', 5: 'érvénytelen cím a partnernél (nincs ilyen DB, vagy kilóg a területből)',
    6: 'érvénytelen hossz (1…222 bájt)', 7: 'túl sok egyidejű kérés (legfeljebb 8)', 8: 'a helyi terület érvénytelen', 9: 'a kérés megszakadt (letöltés / memóriatörlés)',
  };
  // A GET/PUT doboz STATUS kimenete (Studio 0.10.6 / fw 0.9.0-tól) az ipari szabvány szerinti kódokat adja (TIA V20 GET/PUT):
  // ERROR = 0: 0 kész / nincs kérés, 11 az új kérést elutasította (az előző még fut), 25 a kérés folyamatban;
  // ERROR = 1: 1 kommunikációs hiba, 2 a partner negatívan nyugtázott (pl. nincs PUT/GET-engedély), 4 a helyi és a távoli
  // terület nem illik össze (hossz, darab), 8 hozzáférési hiba a partnernél, 10 a helyi memória nem érhető el, 20 túl sok
  // egyidejű kérés. A belső (átviteli) kódokat (PG_STATUS) a VM fordítja át: pgTiaStatus – a C++ VM-ben azonosan.
  const PG_TIA_STATUS = {
    0: 'nincs hiba (a kérés kész, vagy nincs kérés)', 11: 'figyelmeztetés: az új kérés hatástalan, mert az előző még nem fejeződött be',
    25: 'a kommunikáció elindult, a kérés folyamatban', 1: 'kommunikációs hiba: a kapcsolat nincs meg, megszakadt, vagy a partner nem válaszol',
    2: 'a partner negatívan nyugtázta a kérést (pl. nincs engedélyezve rajta a PUT/GET-hozzáférés)',
    4: 'a helyi és a távoli terület nem illik össze (hossz, darabszám), vagy túl hosszú a kérés',
    8: 'hozzáférési hiba a partnernél (nincs ilyen DB, optimalizált elérésű, vagy kilóg a területből)',
    10: 'a helyi memória nem érhető el', 20: 'túl sok egyidejű kérés',
  };
  function pgTiaStatus(code) {
    code &= 0xFFFF;
    if (!code) return 0;
    if (code & 0x80) return 2;
    return code === 4 ? 2 : code === 5 ? 8 : code === 6 ? 4 : code === 7 ? 20 : code === 8 ? 10 : 1;
  }
  function pgTiaStatusText(v) { v &= 0xFFFF; return PG_TIA_STATUS[v] || 'ismeretlen (' + v + ')'; }
  function pgStatusText(v) { v &= 0xFFFF; if (PG_STATUS[v]) return PG_STATUS[v]; if (v & 0x80) return 'Modbus-kivétel ' + (v & 0x7F) + (MB_EXC[v & 0x7F] ? ' (' + MB_EXC[v & 0x7F] + ')' : ''); return 'ismeretlen (' + v + ')'; }
  // a partner Modbus-kivétele → STATUS
  const pgExcStatus = (code) => (code === 1 ? 4 : code === 2 ? 5 : code === 3 ? 6 : 0x80 | (code & 0x7F));

  function mbServerOf(dev) {
    const s = Object.assign({ tcp: false, rtu: false, unit: 1, putget: false, wdMs: 0, statusAddr: '', areas: [] }, (dev && dev.mbServer) || {});
    s.areas = Array.isArray(s.areas) ? s.areas : [];
    return s;
  }
  function mbLinkOf(dev) {
    return Object.assign({ master: null, conn: 'rtu', periodMs: 200, iAddr: '', qAddr: '', statusAddr: '', autoAddr: false, statusFix: false, ip: '' }, (dev && dev.mbLink) || {});
  }
  function normalizeComm(plc) {
    const d = plc.device;
    d.mbServer = mbServerOf(d);
    for (const a of d.mbServer.areas) { a.name = a.name || 'Terulet'; a.dir = a.dir === 'in' ? 'in' : 'out'; a.words = Math.max(1, Math.min(MBS_MAX_WORDS, +a.words || 1)); a.addr = a.addr || ''; a.comment = a.comment || ''; }
    d.mbLink = mbLinkOf(d);
    // 0.6.3: a régi „Fix címek” helyett – a kézi I/Q az alap, a rögzített állapotbájt a haladó beállításokba került
    if ('fixAddr' in d.mbLink) { if (d.mbLink.fixAddr && d.mbLink.statusAddr) d.mbLink.statusFix = true; delete d.mbLink.fixAddr; }
    if (!COMM_KINDS[d.mbLink.conn]) d.mbLink.conn = 'rtu';
    d.conns = Array.isArray(d.conns) ? d.conns.filter((c) => c && typeof c === 'object') : [];
    for (const c of d.conns) { c.id = +c.id || 1; c.name = c.name || 'Kapcsolat_' + c.id; c.conn = COMM_KINDS[c.conn] ? c.conn : 'wifi'; c.partner = c.partner || ''; c.host = c.host || ''; c.ip = c.ip || ''; c.unit = +c.unit || 1; }
    d.netIf = netIfOf(d);   // 0.10.0: régi projektben 'device' (IP közvetlenül az eszközön) – a működés nem változik
  }
  // az átviteli területek regisztercímmel: [{ name, dir, words, addr, reg }]
  function serverAreas(dev) {
    let r = 0;
    return mbServerOf(dev).areas.map((a) => { const o = Object.assign({}, a, { words: Math.max(1, Math.min(MBS_MAX_WORDS, +a.words || 1)), reg: r }); r += o.words; return o; });
  }
  // A master kérései a slave PLC felé: egymás utáni, azonos irányú, folytonos regiszterű területek egy kérésbe (olvasás ≤ 32,
  // írás ≤ 16 regiszter); a master I-címei az 'out', a Q-címei az 'in' területek sorrendjében folytonosak.
  function linkRequests(slave) {
    const reqs = [], areas = [];
    let iOff = 0, qOff = 0, cur = null;
    for (const a of serverAreas(slave.device)) {
      const wr = a.dir === 'in', max = wr ? 16 : 32;
      areas.push(Object.assign({}, a, { area: wr ? 'Q' : 'I', off: wr ? qOff : iOff }));
      for (let k = 0; k < a.words;) {
        const room = cur && cur.write === wr && cur.reg + cur.qty === a.reg + k ? max - cur.qty : 0;
        if (room > 0) { const q = Math.min(room, a.words - k); cur.qty += q; k += q; if (cur.areas.indexOf(a.name) < 0) cur.areas.push(a.name); continue; }
        const q = Math.min(max, a.words - k);
        cur = { fc: wr ? 16 : 3, write: wr, reg: a.reg + k, qty: q, off: wr ? qOff + k * 2 : iOff + k * 2, areas: [a.name] };
        reqs.push(cur); k += q;
      }
      if (wr) qOff += a.words * 2; else iOff += a.words * 2;
    }
    return { reqs, areas, iBytes: iOff, qBytes: qOff };
  }
  const linkSlavesOf = (sol, masterId) => plcsOf(sol).filter((p) => p.device.mbLink && p.device.mbLink.master && (masterId === undefined || p.device.mbLink.master === masterId));
  const plcById = (sol, id) => plcsOf(sol).find((p) => p.id === id) || null;
  const commWdMs = (per) => Math.max(1000, Math.min(60000, (+per || 200) * 3));
  // a master PLC-változói egy slave PLC-hez: területenként egy (1 szó: Word, 2 szó: DWord, több: az első szó), + állapotbájt
  function linkTags(sol, slave) {
    const L = mbLinkOf(slave.device), base = slave.device.name.replace(/[^A-Za-z0-9_]/g, '_');
    const ia = parseAddress(L.iAddr || ''), qa = parseAddress(L.qAddr || '');
    const tags = [];
    for (const a of linkRequests(slave).areas) {
      const b = a.area === 'I' ? ia : qa;
      if (!b) continue;
      const o = b.offset + a.off, w = a.words;
      const addr = `%${a.area}${w === 2 ? 'D' : 'W'}${o}`;
      const nm = String(a.name).replace(/[^A-Za-z0-9_]/g, '_');
      tags.push({ name: `${base}_${nm}`, type: w === 2 ? 'DWord' : 'Word', addr,
        comment: `${slave.device.name} – „${a.name}” átviteli terület (${a.dir === 'out' ? 'tőle jön' : 'neki megy'}, ${w} szó${w > 2 ? `: %${a.area}W${o}…%${a.area}W${o + (w - 1) * 2}` : ''})${a.comment ? ': ' + a.comment : ''}` });
    }
    if (L.statusAddr) tags.push({ name: `${base}_Allapot`, type: 'Byte', addr: L.statusAddr, comment: `${slave.device.name} (${L.conn === 'rtu' ? 'TáltosBus' : 'TáltosNet'}): 0 = rendben, 1 = nem válaszol (felügyeleti idő lejárt), 2 = hibás keret, 16#8x = kivétel, 16#FF = még nincs adat` });
    return tags;
  }
  function linkIoFree(sol, master, slave) {
    const sz = linkRequests(slave), L = mbLinkOf(slave.device), u = usedIoBytes(sol, master, slave);
    const chk = (addr, n, set, area) => { if (!n) return true; const a = parseAddress(addr || ''); if (!a || a.area !== area || a.offset + n > 64) return false; for (let b = a.offset; b < a.offset + n; b++) if (set.has(b)) return false; for (let b = a.offset; b < a.offset + n; b++) set.add(b); return true; };
    return chk(L.iAddr, sz.iBytes, u.I, AREA.I) && chk(L.statusAddr, 1, u.I, AREA.I) && chk(L.qAddr, sz.qBytes, u.Q, AREA.Q);
  }
  function assignLinkAddrs(sol, master, slave) {
    const sz = linkRequests(slave), L = slave.device.mbLink = mbLinkOf(slave.device), u = usedIoBytes(sol, master, slave);
    const i = sz.iBytes ? freeRun(u.I, sz.iBytes, 20, 2) : -1;
    if (sz.iBytes && i >= 0) { for (let b = i; b < i + sz.iBytes; b++) u.I.add(b); L.iAddr = '%IW' + i; } else L.iAddr = '';
    let st = freeRun(u.I, 1, 40, 1); if (st < 0) st = freeRun(u.I, 1, 0, 1);
    L.statusAddr = st >= 0 ? '%IB' + st : '';
    const q = sz.qBytes ? freeRun(u.Q, sz.qBytes, 10, 2) : -1;
    L.qAddr = sz.qBytes && q >= 0 ? '%QW' + q : '';
    return !!(L.iAddr || !sz.iBytes) && !!(L.qAddr || !sz.qBytes);
  }
  // A PLC Modbus-szerverének állapotbájtja (felügyelet): a saját I-területén
  function serverTags(plc) {
    const s = mbServerOf(plc.device);
    if (!s.statusAddr || !(s.tcp || s.rtu)) return [];
    return [{ name: 'Modbus_Szerver_Allapot', type: 'Byte', addr: s.statusAddr, comment: `Modbus-szerver felügyelete: 0 = a master a felügyeleti időn belül kérdezett, 1 = lejárt a felügyeleti idő (${s.wdMs || 0} ms), 16#FF = még nem volt kérés` }];
  }

  // Közvetlen cím a GET/PUT-hoz: P#DB1.DBX0.0 BYTE 10, P#M100.0 WORD 2, vagy egyszerű cím (%MB4, %MW10, %DB2.DBD0).
  // Visszaad: { area, db, off, len, text } vagy { error }
  const PTR_UNITS = { BOOL: 1, BYTE: 1, CHAR: 1, SINT: 1, USINT: 1, WORD: 2, INT: 2, UINT: 2, DATE: 2, DWORD: 4, DINT: 4, UDINT: 4, REAL: 4, TIME: 4, TOD: 4, LREAL: 8 };
  function parsePtr(text) {
    const s = String(text || '').trim().toUpperCase().replace(/\s+/g, ' ');
    if (!s) return { error: 'üres' };
    let m = /^P#\s?(?:DB(\d+)\.DBX|([IQM]))\s?(\d+)\.([0-7]) ([A-Z]+) (\d+)$/.exec(s);
    if (m) {
      if (m[5] === 'BOOL') {   // egyetlen bit (ipari GET/PUT: BOOL, bittömb nélkül; fw 0.9.1)
        if (+m[6] !== 1) return { error: 'BOOL-ból csak egy bit vihető (bittömb nem) – több bithez BYTE / WORD kell' };
        const t = m[1] ? `P#DB${+m[1]}.DBX${+m[3]}.${+m[4]} BOOL 1` : `P#${m[2]}${+m[3]}.${+m[4]} BOOL 1`;
        return { area: m[1] ? AREA.D : AREA[m[2]], db: m[1] ? +m[1] : 0, off: +m[3], bit: +m[4], isBit: true, len: 1, text: t };
      }
      if (+m[4] !== 0) return { error: `a terület csak bájthatáron kezdődhet (${m[3]}.0) – egy bithez BOOL 1 kell` };
      const u = PTR_UNITS[m[5]];
      if (!u) return { error: `ismeretlen típus a mutatóban: ${m[5]} (BOOL, BYTE, CHAR, SINT, USINT, WORD, INT, UINT, DATE, DWORD, DINT, UDINT, REAL, TIME, TOD, LREAL)` };
      const len = u * (+m[6]);
      return m[1] ? { area: AREA.D, db: +m[1], off: +m[3], len, text: `P#DB${+m[1]}.DBX${+m[3]}.0 ${m[5]} ${+m[6]}` }
        : { area: AREA[m[2]], db: 0, off: +m[3], len, text: `P#${m[2]}${+m[3]}.0 ${m[5]} ${+m[6]}` };
    }
    const a = parseAddress(s);
    if (a) {
      if (!a.width) return a.db !== undefined ? { area: AREA.D, db: a.db, off: a.offset, bit: a.bit, isBit: true, len: 1, text: a.text } : { area: a.area, db: 0, off: a.offset, bit: a.bit, isBit: true, len: 1, text: a.text };
      return a.db !== undefined ? { area: AREA.D, db: a.db, off: a.offset, len: a.width, text: a.text } : { area: a.area, db: 0, off: a.offset, len: a.width, text: a.text };
    }
    return { error: `érvénytelen távoli cím: ${text} (pl. P#DB1.DBX0.0 BYTE 10 vagy %MW100)` };
  }

  // PUT/GET kapcsolat-azonosító (ID): az ipari szoftverek mintájára 256-tól (W#16#100) osztjuk ki, a lábon hexában
  const PG_ID_BASE = 0x100;
  function connIdText(id) { return 'W#16#' + (+id & 0xFFFF).toString(16).toUpperCase(); }
  // az ID láb szövegéből a szám (1, 256, 16#100, W#16#100); nem állandó / üres → null
  function connIdOf(text) {
    const s = String(text == null ? '' : text).trim().toUpperCase().replace(/_/g, '');
    let m = /^(?:W#|WORD#)?16#([0-9A-F]{1,4})$/.exec(s); if (m) return parseInt(m[1], 16);
    m = /^(?:W#|WORD#|UINT#)?(\d{1,5})$/.exec(s); if (m && +m[1] <= 0xFFFF) return +m[1];
    return null;
  }
  function nextConnId(dev) {
    const used = new Set(((dev && dev.conns) || []).map((c) => +c.id));
    let id = PG_ID_BASE; while (used.has(id)) id++;
    return id;
  }

  // ---- Modbus-szerver (a firmware tplc_modbus.h tmb::Server párja; a szimulátorban a projekt PLC-i között) ----
  // srv: a programkép 'MBS1' (és 'DBD1') függelékéből (readImageHeader → h.mbServer). Visszaad: válasz-PDU (Array)
  function mbServe(vm, srv, pdu, nowMs) {
    const fc = pdu[0];
    const ex = (code) => [fc | 0x80, code];
    const r16 = (o) => (pdu[o] << 8) | pdu[o + 1];
    const winOf = (reg, q, wr) => {
      // minden regiszter egy (írásnál írható) területbe essen; egy kérés több szomszédos területet is átfoghat
      const out = [];
      for (let k = 0; k < q; k++) {
        const r = reg + k, w = srv.wins.find((x) => r >= x.reg && r < x.reg + x.words);
        if (!w || (wr && !w.wr)) return null;
        out.push([w.area, w.off + (r - w.reg) * 2]);
      }
      return out;
    };
    if (srv) srv.lastMs = nowMs, srv.seen = true;
    if (fc === 3 || fc === 4) {
      if (pdu.length !== 5) return ex(3);
      const a = r16(1), q = r16(3);
      if (q < 1 || q > 125) return ex(3);
      const map = winOf(a, q, false); if (!map) return ex(2);
      const out = [fc, q * 2];
      for (const [ar, off] of map) { const m = vm.mem[ar]; out.push(m[off] || 0, m[off + 1] || 0); }
      return out;
    }
    if (fc === 6 || fc === 16) {
      let a = r16(1), q, at;
      if (fc === 6) { if (pdu.length !== 5) return ex(3); q = 1; at = 3; }
      else { q = r16(3); if (q < 1 || q > 123 || pdu[5] !== q * 2 || pdu.length !== 6 + q * 2) return ex(3); at = 6; }
      const map = winOf(a, q, true); if (!map) return ex(2);
      map.forEach(([ar, off], k) => { const m = vm.mem[ar]; m[off] = pdu[at + k * 2]; m[off + 1] = pdu[at + k * 2 + 1]; });
      return fc === 6 ? pdu.slice(0, 5) : [16, pdu[1], pdu[2], pdu[3], pdu[4]];
    }
    if (fc === FC_GET || fc === FC_PUT) {
      if (!(srv.flags & 4)) return ex(1);
      if (pdu.length < 7) return ex(3);
      // bitátvitel (fw 0.9.1, ipari GET/PUT: egy Bool): a terület bájtja 0x80 | bit << 4 | terület, hossz 1, az adat 0/1
      const bitMode = !!(pdu[1] & 0x80), bit = (pdu[1] >> 4) & 7;
      const area = bitMode ? pdu[1] & 0x0F : pdu[1], db = r16(2), off = r16(4), len = pdu[6];
      if (bitMode && len !== 1) return ex(3);
      if (len < 1 || len > PG_MAX_LEN || (fc === FC_PUT && pdu.length !== 7 + len) || (fc === FC_GET && pdu.length !== 7)) return ex(3);
      let base = -1, size = 0;
      if (area === AREA.I || area === AREA.Q || area === AREA.M) { base = 0; size = AREA_SIZE[area]; }
      else if (area === AREA.D) { const d = (srv.dbs || []).find((x) => x.no === db); if (d) { base = d.off; size = d.size; } }
      if (base < 0 || off + len > size) return ex(2);
      const m = vm.mem[area];
      if (bitMode) {
        if (fc === FC_GET) return [FC_GET, 1, (m[base + off] >> bit) & 1];
        if (area !== AREA.M && area !== AREA.D) return ex(2);
        m[base + off] = pdu[7] & 1 ? m[base + off] | (1 << bit) : m[base + off] & ~(1 << bit);
        return [FC_PUT].concat(pdu.slice(1, 7));
      }
      if (fc === FC_GET) return [FC_GET, len].concat(Array.from(m.subarray(base + off, base + off + len)));
      if (area !== AREA.M && area !== AREA.D) return ex(2);
      m.set(pdu.slice(7, 7 + len), base + off);
      return [FC_PUT].concat(pdu.slice(1, 7));
    }
    return ex(1);
  }
  // a szerver felügyeleti állapota (0 rendben, 1 lejárt, 0xFF még nem volt kérés)
  function mbServerStatus(srv, nowMs) {
    if (!srv || !srv.seen) return 0xFF;
    return srv.wd && nowMs - srv.lastMs > srv.wd ? 1 : 0;
  }

  // ---- Szimulátor: a projekt PLC-i közötti adatcsere (TáltosBus/TáltosNet, PUT/GET) ----
  // list: [{ plc, vm (null = nincs letöltve), run, devs: [{ conn, slave, ip, name, sim }] – a PLC szimulációs eszközei (simDevice), name = az állomásban tárolt eszköznév }]; minden szimulátor-ütemben hívandó (a ciklusok között, mint a firmware-ben)
  function simComm(list, nowMs) {
    const live = list.filter((x) => x.vm && x.vm.header);
    const byHost = (name) => live.find((x) => String(x.plc.device.host || '').toLowerCase() === String(name || '').toLowerCase()) || null;
    const byUnit = (self, unit) => live.find((x) => x !== self && x.vm.header.mbServer && (x.vm.header.mbServer.flags & 2) && x.vm.header.mbServer.unit === unit) || null;
    const srvOf = (x) => { const h = x.vm.header; if (!h.mbServer) return null; x.vm._srv = x.vm._srv && x.vm._srv.h === h ? x.vm._srv : Object.assign({ h, seen: false, lastMs: 0 }, h.mbServer); return x.vm._srv; };
    const ask = (x, flagBit, pdu) => { if (!x) return null; if (x.sim) return simDevPdu(x.sim, pdu); const s = srvOf(x); if (!s || !(s.flags & flagBit)) return null; return mbServe(x.vm, s, pdu, nowMs); };
    for (const me of live) {
      const h = me.vm.header, vm = me.vm;
      const cs = vm._comm && vm._comm.h === h ? vm._comm : (vm._comm = { h, next: {}, ok: {}, jobAt: {} });
      const I = vm.mem[0], Q = vm.mem[1];
      const exchange = (key, per, st, target, flagBit, items, stn) => {
        if ((cs.next[key] || 0) > nowMs) return;
        cs.next[key] = nowMs + per;
        let res = target ? 0 : 1;
        if (target && stn) stationPrep(target.sim, stn, me.run);
        if (target) for (const it of items) {
          let pdu;
          if (it.fc === 3 || it.fc === 4) pdu = [it.fc, it.reg >> 8, it.reg & 0xFF, 0, it.qty];
          else { if (!me.run) continue; const d = Array.from(Q.subarray(it.off, it.off + it.qty * 2)); pdu = it.fc === 6 ? [6, it.reg >> 8, it.reg & 0xFF].concat(d.slice(0, 2)) : [16, it.reg >> 8, it.reg & 0xFF, 0, it.qty, it.qty * 2].concat(d); }
          const r = ask(target, flagBit, pdu);
          if (!r) { res = 1; break; }
          if (r[0] & 0x80) { res = 0x80 | r[1]; break; }
          if ((it.fc === 3 || it.fc === 4) && it.off + it.qty * 2 <= 64) I.set(r.slice(2, 2 + it.qty * 2), it.off);
        }
        // felügyeleti idő: egy elmaradt válasz még nem hiba
        if (res === 0) cs.ok[key] = nowMs;
        else if (res === 1 && cs.ok[key] && nowMs - cs.ok[key] < (stn ? stn.wd : commWdMs(per))) return;
        // kiesett állomás: a bemenetei 0-nak olvasódnak
        if (res && stn) for (const it of items) if (it.fc === 3 || it.fc === 4) I.fill(0, it.off, Math.min(64, it.off + it.qty * 2));
        if (st !== 0xFFFF && st < 64) I[st] = res;
      };
      // TáltosBus: a Modbus RTU tételek közül, amelyikre a projektben van szerver (más eszközt a szimulátor nem játszik el)
      if (h.modbus) h.modbus.items.forEach((it, k) => { if (it.fc === 80) return; const t = (me.devs || []).find((d) => d.conn !== 'eth' && d.slave === it.slave) || byUnit(me, it.slave); if (t) exchange('r' + k, it.per || 200, it.st, t, 2, [it], t.sim && (h.stations || []).find((q) => !q.eth && q.unit === it.slave)); });
      // TáltosNet: partnerenként egy kör
      if (h.tcpLinks) h.tcpLinks.forEach((p, k) => {
        const d = p.host ? null : (me.devs || []).find((x) => x.conn === 'eth' && x.ip === p.ip), stn = d && (h.stations || []).find((q) => q.eth && q.ip === p.ip);
        // az állomást a neve alapján keresi: aki azt a nevet viseli, az kapja ezt az IP-címet és a beállításokat
        const t = p.host ? byHost(p.host) : stn ? (me.devs || []).find((x) => x.conn === 'eth' && x.name === stn.host) : d;
        if (d || p.host) exchange('t' + k, p.per || 200, p.st, t, 1, p.items, stn);
      });
      // PUT/GET
      if (vm.jobs) vm.jobs.forEach((j, i) => {
        if (!j || j.state !== 1) return;
        const c = (h.pgConns || []).find((x) => x.id === j.conn);
        if (!c) { vm.jobDone(i, 3); return; }
        const t = c.kind === 1 ? byUnit(me, c.unit) : byHost(c.host);
        const pdu = [j.put ? FC_PUT : FC_GET, j.area, j.db >> 8, j.db & 0xFF, j.off >> 8, j.off & 0xFF, j.len].concat(j.put ? Array.from(j.data.subarray(0, j.len)) : []);
        const r = ask(t, c.kind === 1 ? 2 : 1, pdu);
        if (!r) { if (!cs.jobAt[i]) cs.jobAt[i] = nowMs; if (nowMs - cs.jobAt[i] >= (c.tmo || 1000)) { delete cs.jobAt[i]; vm.jobDone(i, 1); } return; }
        delete cs.jobAt[i];
        if (r[0] & 0x80) vm.jobDone(i, pgExcStatus(r[1]));
        else vm.jobDone(i, 0, j.put ? null : r.slice(2, 2 + j.len));
      });
    }
    // a szerverek felügyeleti állapotbájtja
    for (const x of live) { const s = x.vm._srv, h = x.vm.header; if (h.mbServer && h.mbServer.st !== 0xFFFF && h.mbServer.st < 64) x.vm.mem[0][h.mbServer.st] = mbServerStatus(s && s.h === h ? s : null, nowMs); }
  }

  // ------------------------------------------------------------------
  // HMI (webes kezelőfelület, mint a WinCC Unified) – projektmodell és fordítás
  // ------------------------------------------------------------------
  // project.hmi = { size: '800x480', start: képernyő-id, screens: [{ id, name, bg, objects: [{ id, type, x, y, w, h, … }] }] }
  const HMI_SIZES = { '800x480': [800, 480], '1024x600': [1024, 600], '1280x800': [1280, 800], '390x780': [390, 780], '780x390': [780, 390] };
  const HMI_TAG_KIND = { button: 'bool', lamp: 'bool', value: 'any', input: 'num', bar: 'num', slider: 'num' };
  const HMI_WRITES = { button: true, input: true, slider: true };
  function newHmiScreen(name) { return { id: newId(), name: name || 'Főképernyő', bg: '#f4f6f8', objects: [] }; }
  function normalizeHmi(p) {
    if (!p.hmi || typeof p.hmi !== 'object') p.hmi = { size: '800x480', screens: [newHmiScreen()] };
    const h = p.hmi;
    if (!HMI_SIZES[h.size]) h.size = '800x480';
    h.screens = Array.isArray(h.screens) && h.screens.length ? h.screens : [newHmiScreen()];
    for (const sc of h.screens) {
      if (!sc.id) sc.id = newId();
      sc.name = sc.name || 'Képernyő';
      sc.objects = Array.isArray(sc.objects) ? sc.objects : [];
      for (const o of sc.objects) { if (!o.id) o.id = newId(); }
    }
    if (!h.screens.some((sc) => sc.id === h.start)) h.start = h.screens[0].id;
    return h;
  }
  function hmiHasContent(p) { return !!(p.hmi && p.hmi.screens.some((sc) => sc.objects.length)); }

  // ---- terepi eszközök a Táltos Gyárban (0.20.0): a letöltött program RS485-ös Modbus-tételei, a Gyár eszközei ezekre felelnek ----
  // others: a projekt többi szimulált PLC-jének VM-je – amelyik cím közülük valakié, azt a Studio maga szolgálja ki (simComm)
  // tcp: a hálózaton elérhető terepi eszközök (név nélküli partnerek) IP-címmel
  function busOf(vm, others) {
    const h = vm && vm.header; if (!h) return null;
    const m = h.modbus, tcp = (h.tcpLinks || []).filter((p) => !p.host).map(({ ip, unit, per, st, items }) => ({ ip, unit, per, st, items: items.map((it) => Object.assign({}, it)) }));
    if (!m && !tcp.length) return null;
    const own = new Set((others || []).map((v) => v && v.header && v.header.mbServer).filter((s) => s && (s.flags & 2)).map((s) => s.unit));
    return { baud: m ? m.baud : 0, format: m ? m.format : '8N1', items: m ? m.items.filter((it) => it.fc !== 80 && !own.has(it.slave)).map(({ slave, fc, reg, qty, off, st, per }) => ({ slave, fc, reg, qty, off, st, per })) : [], tcp, stations: h.stations || [] };
  }

  // ---- HMI a Táltos Gyárban (0.19.0): a szimulált PLC HMI-jeinek listája és kiszolgálása ----
  // a PLC-hez kötött panelek, utánuk a webes HMI: { id, name, kind 'panel' | 'web', conn, status, content }
  function hmisOf(sol, plc) {
    const out = panelsOf(sol, plc.id).map((d) => ({ id: d.id, name: d.name, kind: 'panel', conn: d.conn, status: d.statusAddr || '', content: hmiHasContent(d) }));
    if (plc.hmi) out.push({ id: 'web', name: plc.hmi.name || 'HMI', kind: 'web', conn: 'wifi', status: '', content: hmiHasContent(plc) });
    return out;
  }
  // egy HMI fordítása (id: 'web' vagy a panel azonosítója); c = a PLC lefordított programja
  function compileHmiOf(sol, plc, id, c) {
    useTypes(plc);
    if (id === 'web') return plc.hmi ? compileHmi(plc, c) : null;
    const d = panelsOf(sol, plc.id).find((x) => x.id === id);
    return d ? compileHmi(panelHmiProject(plc, d), c) : null;
  }
  // egy HMI-változó olvasása / írása a szimulátor memóriájában (írni csak az írhatónak jelöltet lehet)
  function hmiRead(vm, t) { const m = vm.mem[t.area]; return t.bit !== null ? Uint8Array.of((m[t.offset] >> t.bit) & 1) : m.slice(t.offset, t.offset + t.size); }
  function hmiWrite(vm, t, bytes) {
    if (!t.w || !bytes || bytes.length !== t.size) return false;
    if (t.bit !== null) vm.setBit(t.area, t.offset, t.bit, bytes[0] ? 1 : 0); else for (let k = 0; k < t.size; k++) vm.mem[t.area][t.offset + k] = bytes[k];
    return true;
  }
  // kérés: { sig, idx: [változó], w: [[változó, bájtok]] } → { sig, vals } vagy, ha a kérő más HMI-tervet ismer, { sig, model }
  function hmiServe(hc, vm, m) {
    if (!hc.sig) hc.sig = hex32(crc32(utf8Bytes(hc.json))) + hex32(crc32(hc.tagsBin));
    if (m.sig !== hc.sig) return { sig: hc.sig, model: hc.model };
    for (const [i, b] of (Array.isArray(m.w) ? m.w : []).slice(0, 32)) if (hc.tags[i]) hmiWrite(vm, hc.tags[i], b);
    return { sig: hc.sig, vals: (Array.isArray(m.idx) ? m.idx : []).slice(0, 512).map((i) => (hc.tags[i] ? hmiRead(vm, hc.tags[i]) : null)) };
  }
  const hex32 = (n) => (n >>> 0).toString(16).padStart(8, '0');
  const utf8Bytes = (s) => new TextEncoder().encode(s);

  // A HMI lefordítása a program szimbólumai alapján: változótábla (cím, típus, írható) + futásidejű modell.
  // Írni csak M-et és DB-t lehet (a bemenet/kimenet és a program felülírása a hálózatról tiltott).
  function compileHmi(project, compiled) {
    const errors = [], warnings = [];
    if (!project.hmi) return { ok: true, errors, warnings, model: null, json: '', tagsBin: new Uint8Array(0), tags: [], hasContent: false };
    const h = normalizeHmi(project);
    const syms = compiled && compiled.symCtx ? compiled.symCtx : { map: buildSymbols(project.tags).map, dbs: new Map(), dbByNum: new Map() };
    const tags = [], keyIdx = new Map();
    const screenIds = new Set(h.screens.map((sc) => sc.id));
    const [W, H] = HMI_SIZES[h.size];
    const screens = h.screens.map((sc) => {
      const used = new Set();
      const objects = sc.objects.map((o) => {
        const where = { where: 'hmi', screen: sc.id, obj: o.id, block: 'HMI: ' + sc.name };
        const out = Object.assign({}, o);
        delete out.tagText;
        const kind = HMI_TAG_KIND[o.type];
        out.tag = -1;
        if (o.type === 'button') out.fb = -1;
        // változó → a HMI-változótábla indexe (hiba esetén null; a hibát felveszi)
        const bind = (txt, want, writes, what) => {
          const op = parseOperand(txt, syms);
          if (op.error || op.kind !== 'mem') { errors.push(Object.assign({ msg: `${sc.name}: ${op.error || 'állandó nem köthető HMI-objektumhoz'} (${txt})` }, where)); return null; }
          if (op.local) { errors.push(Object.assign({ msg: `${sc.name}: lokális változó (#) nem köthető HMI-hoz: ${txt}` }, where)); return null; }
          if (op.dyn) { errors.push(Object.assign({ msg: `${sc.name}: HMI-hoz csak állandó indexű tömbelem köthető (pl. "DB".Tömb[3]): ${txt}` }, where)); return null; }
          if ([AREA.I, AREA.Q, AREA.M, AREA.D].indexOf(op.area) < 0) { errors.push(Object.assign({ msg: `${sc.name}: ez a memóriaterület nem érhető el a HMI-ből: ${txt}` }, where)); return null; }
          if (op.type > T.TIME) { errors.push(Object.assign({ msg: `${sc.name}: ${TYPE_NAME[op.type]} típusú változó még nem köthető HMI-objektumhoz (${txt}); a HMI a Bool, Byte, Word, DWord, Int, DInt, Real és Time típust ismeri. Tipp: MOVE / CONV egy ilyen típusú segédváltozóba.` }, where)); return null; }
          const isBool = op.type === T.BOOL;
          if (want === 'bool' && !isBool) { errors.push(Object.assign({ msg: `${sc.name}: ${what} Bool változót kér (${txt}: ${TYPE_NAME[op.type]}).` }, where)); return null; }
          if (want === 'num' && isBool) { errors.push(Object.assign({ msg: `${sc.name}: ez az objektum számot kér, nem Bool-t (${txt}).` }, where)); return null; }
          if (writes && op.area !== AREA.M && op.area !== AREA.D) { errors.push(Object.assign({ msg: `${sc.name}: a HMI csak M-memóriába vagy adatblokkba írhat (${txt}). A bemenetet/kimenetet a program kezelje egy M-bit vagy DB-változó alapján.` }, where)); return null; }
          const key = op.area + '|' + op.offset + '|' + (isBool ? op.bit : 'x') + '|' + op.type;
          let i = keyIdx.get(key);
          if (i === undefined) {
            i = tags.length; keyIdx.set(key, i);
            tags.push({ type: TYPE_NAME[op.type], w: false, name: op.sym || (op.tag ? '"' + op.tag + '"' : op.addr) || txt, area: op.area, offset: op.offset, bit: isBool ? op.bit : null, size: isBool ? 1 : TYPE_SIZE[op.type] });
          }
          if (writes) tags[i].w = true;
          used.add(i);
          return i;
        };
        if (kind) {
          const txt = String(o.tag || '').trim();
          if (!txt) { errors.push(Object.assign({ msg: `${sc.name}: a(z) „${o.text || o.label || o.type}” objektumhoz nincs változó rendelve.` }, where)); return out; }
          const i = bind(txt, kind, !!HMI_WRITES[o.type], o.type === 'button' ? 'a nyomógomb' : 'a jelzőlámpa');
          if (i === null) return out;
          out.tag = i;
        }
        // nyomógomb visszajelző változója (0.5.7): csak olvasott Bool, a gomb 1/0 kinézetét váltja
        if (o.type === 'button' && String(o.fb || '').trim()) {
          const i = bind(String(o.fb).trim(), 'bool', false, 'a nyomógomb visszajelzése');
          if (i !== null) out.fb = i;
        }
        if (o.type === 'nav' && o.target && !screenIds.has(o.target)) warnings.push(Object.assign({ msg: `${sc.name}: a képernyőváltó célképernyője már nem létezik.` }, where));
        if (o.x < 0 || o.y < 0 || o.x + o.w > W + 1 || o.y + o.h > H + 1) warnings.push(Object.assign({ msg: `${sc.name}: egy objektum kilóg a képernyőből.` }, where));
        return out;
      });
      if (used.size > 128) errors.push({ where: 'hmi', screen: sc.id, block: 'HMI: ' + sc.name, msg: `${sc.name}: egy képernyőn legfeljebb 128 különböző változó lehet (most ${used.size}).` });
      return { id: sc.id, name: sc.name, bg: sc.bg, objects };
    });
    if (tags.length > 512) errors.push({ where: 'hmi', block: 'HMI', msg: `A HMI legfeljebb 512 változót használhat (most ${tags.length}).` });
    const model = { v: 1, name: project.name || '', plc: (project.device && project.device.name) || '', size: { w: W, h: H }, start: h.start, look: h.look || 'flat', reflow: h.reflow !== false, screens, tags: tags.map((t) => ({ type: t.type, w: t.w, name: t.name })) };
    const json = JSON.stringify(model);
    if (json.length > 98000) errors.push({ where: 'hmi', block: 'HMI', msg: 'A HMI-projekt túl nagy (legfeljebb kb. 96 kB).' });
    const tagsBin = new Uint8Array(6 + tags.length * 6);
    tagsBin.set([0x48, 0x54, 0x47, 0x31, tags.length & 0xFF, tags.length >> 8], 0);
    tags.forEach((t, i) => tagsBin.set([t.area, t.offset & 0xFF, t.offset >> 8, t.bit === null ? 0xFF : t.bit, t.size, t.w ? 1 : 0], 6 + i * 6));
    return { ok: !errors.length, errors, warnings, model, json, tagsBin, tags, hasContent: hmiHasContent(project) };
  }

  // HMI-felhasználók (a PLC csak a só + jelszó-hash párost kapja; a projektfájlba nem kerül)
  // users: [{ name, saltHex, hashHex, role }]
  function encodeUsers(users) {
    if (users.length > 8) throw new Error('Legfeljebb 8 felhasználó lehet.');
    const seen = new Set();
    for (const u of users) {
      if (!/^[A-Za-z0-9._-]{1,16}$/.test(u.name || '')) throw new Error('Érvénytelen felhasználónév: ' + u.name);
      if (seen.has(u.name)) throw new Error('Kétszer szerepel: ' + u.name);
      seen.add(u.name);
      if (!/^[0-9a-f]{32}$/i.test(u.saltHex) || !/^[0-9a-f]{64}$/i.test(u.hashHex) || !(u.role >= 1 && u.role <= 3)) throw new Error('Hibás felhasználói adat: ' + u.name);
    }
    const out = new Uint8Array(5 + users.length * 65);
    out.set([0x54, 0x55, 0x53, 0x31, users.length], 0);
    users.forEach((u, i) => {
      const o = 5 + i * 65;
      const nb = new TextEncoder().encode(u.name).slice(0, 16);
      out.set(nb, o);
      for (let k = 0; k < 16; k++) out[o + 16 + k] = parseInt(u.saltHex.substr(k * 2, 2), 16);
      for (let k = 0; k < 32; k++) out[o + 32 + k] = parseInt(u.hashHex.substr(k * 2, 2), 16);
      out[o + 64] = u.role;
    });
    return out;
  }
  // Hálózati beállítás: { wifi, apFallback, ssid, pass, keepPass, host, apPass, keepApPass }
  // WiFi-mód (Studio) → jelzők. A „csak saját hálózat” üres SSID-vel + tartalék jelzővel is megy, így a 0.3.0-s firmware is érti.
  const WIFI_MODES = { off: 'Ki', sta: 'Meglévő hálózat', ap: 'Saját hálózat', both: 'Mindkettő' };
  function netCfgFromMode(mode, o) {
    return Object.assign({}, o, {
      wifi: mode !== 'off',
      ssid: mode !== 'ap' ? o.ssid : '',   // kikapcsolva is megmarad a hálózat (a jelszóval együtt), hogy visszakapcsoláskor ne kelljen újra beírni
      // nincs automatikus (30 s utáni) tartalék: a mód mindig kifejezetten választott. A bit1 csak a „Saját hálózat”
      // módban kerül be, hogy a 0.3.0-s firmware is azonnal AP-t indítson.
      apFallback: mode === 'ap',
      apAlways: mode === 'ap' || mode === 'both',
    });
  }
  function wifiModeOf(ni) {
    if (!ni.wifi) return 'off';
    if (ni.apAlways || (ni.apFallback && !ni.ssid)) return ni.ssid ? 'both' : 'ap';
    return 'sta';
  }
  function encodeNetCfg(c) {
    const out = new Uint8Array(1 + 33 + 65 + 33 + 65);
    // bit0 WiFi be, bit1 saját hálózat tartaléknak, bit2/3 jelszó változatlan, bit4 saját hálózat mindig (fw 0.3.1),
    // bit5 mérnöki hozzáférés hálózaton: programletöltés, online, firmware-frissítés (fw 0.6.0), bit6 védelem nélküli (oktatási) mód (fw 0.7.0)
    out[0] = (c.wifi ? 1 : 0) | (c.apFallback ? 2 : 0) | (c.keepPass ? 4 : 0) | (c.keepApPass ? 8 : 0) | (c.apAlways ? 16 : 0) | (c.eng ? 32 : 0) | (c.open ? 64 : 0);
    const put = (str, at, max) => { const b = new TextEncoder().encode(str || ''); if (b.length > max) throw new Error('Túl hosszú: ' + str); out.set(b, at); };
    put(c.ssid, 1, 32); put(c.pass, 34, 64); put(c.host, 99, 32); put(c.apPass, 132, 64);
    return out;
  }
  const HMI_FILE = { JSON: 1, TAGS: 2, PAGE: 3, SIG: 4 };   // SIG (fw 0.8.0): a projekt blokkonkénti aláírásai (/proj.sig)

  // ------------------------------------------------------------------
  // CRC
  // ------------------------------------------------------------------
  const CRC_TABLE = (() => {
    const t = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
      t[n] = c >>> 0;
    }
    return t;
  })();
  function crc32(bytes, start, end) {
    let c = 0xFFFFFFFF;
    for (let i = start || 0; i < (end === undefined ? bytes.length : end); i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xFF] ^ (c >>> 8);
    return (c ^ 0xFFFFFFFF) >>> 0;
  }
  function crc16(bytes, start, end) { // CRC-16/CCITT-FALSE
    let c = 0xFFFF;
    for (let i = start || 0; i < (end === undefined ? bytes.length : end); i++) {
      c ^= bytes[i] << 8;
      for (let k = 0; k < 8; k++) c = c & 0x8000 ? ((c << 1) ^ 0x1021) & 0xFFFF : (c << 1) & 0xFFFF;
    }
    return c;
  }

  // ------------------------------------------------------------------
  // Fordító
  // ------------------------------------------------------------------
  class Emitter {
    constructor() { this.b = []; }
    get pos() { return this.b.length; }
    u8(v) { this.b.push(v & 0xFF); }
    u16(v) { this.b.push(v & 0xFF, (v >> 8) & 0xFF); }
    i32(v) { this.b.push(v & 0xFF, (v >>> 8) & 0xFF, (v >>> 16) & 0xFF, (v >>> 24) & 0xFF); }
    patch16(at, v) { this.b[at] = v & 0xFF; this.b[at + 1] = (v >> 8) & 0xFF; }
    operand(o) {
      if (!o) { this.u8(AREA.NONE << 4); this.u8(0); this.u8(0); this.u8(0); this.u8(0); return; }
      const vt = vmT(o.type);
      if (isNewVmType(vt)) this.fw0100 = true;
      if (o.slot !== undefined) { this.u8(((9 + o.slot) << 4) | vt); this.u8(0); this.u16(0); this.u8(0); return; }
      if (o.kind === 'const') {
        if (vt === T.LREAL) throw new Error('LReal állandó csak a D-területi állandótárból (fordítóhiba)');
        this.u8((AREA.K << 4) | vt);
        if (o.type === T.REAL) {
          const f = new Float32Array([o.value]);
          const u = new Uint8Array(f.buffer);
          this.b.push(u[0], u[1], u[2], u[3]);
        } else this.i32(o.value | 0);
        return;
      }
      this.u8((o.area << 4) | vt);
      this.u8(o.bit || 0);
      this.u16(o.offset);
      this.u8(0);
    }
  }

  // ctx (nem kötelező): { fieldItems, fieldErrors } – a hálózati nézetben a PLC-hez kötött Modbus-eszközök tételei (plcContext)
  // PLC-adattípusok ellenőrzése: egyedi, érvényes név, ismert tagtípusok, nincs körkörös hivatkozás
  const IDENT_RE = /^[A-Za-z_áéíóöőúüűÁÉÍÓÖŐÚÜŰ][\wáéíóöőúüűÁÉÍÓÖŐÚÜŰ]*$/;
  function checkTypes(plc) {
    const errs = [], seen = new Set();
    for (const u of (plc && plc.types) || []) {
      const nm = String(u.name || '').trim();
      const E1 = (msg) => errs.push({ block: nm || 'PLC-adattípus', udtId: u.id, where: 'udt', msg });
      if (!IDENT_RE.test(nm)) { E1(`Érvénytelen PLC-adattípus név: "${nm}".`); continue; }
      if (seen.has(nm.toLowerCase())) E1(`A(z) "${nm}" PLC-adattípus többször szerepel.`);
      if (/^(dtl|struct|string)$/i.test(nm) || TYPE_BY_NAME[nm]) E1(`A(z) "${nm}" foglalt típusnév.`);
      seen.add(nm.toLowerCase());
      const ms = (u.members || []).filter((v) => v && String(v.name || '').trim());
      if (!ms.length) E1(`"${nm}": a PLC-adattípusnak nincs tagja.`);
      const ns = new Set();
      for (const v of ms) {
        const vn = String(v.name).trim();
        if (!IDENT_RE.test(vn)) E1(`"${nm}": érvénytelen tagnév: "${vn}".`);
        if (ns.has(vn.toLowerCase())) E1(`"${nm}": a(z) "${vn}" tag többször szerepel.`);
        ns.add(vn.toLowerCase());
        const mt = String(v.type || '');
        const ref = UDT_RE.exec(mt) || (ARRAY_RE.exec(mt) && UDT_RE.exec(ARRAY_RE.exec(mt)[3]));
        if (ref && ref[1].trim().toLowerCase() === nm.toLowerCase()) { E1(`"${nm}".${vn}: a típus nem tartalmazhatja önmagát.`); continue; }
        if (!parseVarType(v.type, v.members)) E1(`"${nm}".${vn}: ismeretlen vagy körkörösen hivatkozott adattípus (${v.type}).`);
      }
    }
    return errs;
  }
  function compileProject(project, ctx) {
    const rtuPanels = [];   // RS485-ös HMI-panelek a Modbus-tételek sorrendjében (a 'HPT1' táblához)
    const errors = [];
    const warnings = [];
    const hwList = (ctx && ctx.hw) || [];
    const hwMap = new Map(hwList.map((x) => [x.name.toLowerCase(), x]));
    const sym = buildSymbols(project.tags);
    sym.errors.forEach((e) => errors.push(Object.assign({ block: 'PLC változók' }, e)));
    // PLC-adattípusok (UDT)
    useTypes(project);
    checkTypes(project).forEach((e) => errors.push(e));

    // --- Eszközkonfiguráció ---
    const dev = project.device || {};
    // rendszer- és órajel-memória (MB-cím, mint a TIA CPU-tulajdonságaiban)
    const smc = dev.sysMem || {}, cmc = dev.clockMem || {};
    const sysCfg = (smc.enabled || cmc.enabled) ? { sys: smc.enabled ? (smc.byte | 0) : 0xFFFF, clk: cmc.enabled ? (cmc.byte | 0) : 0xFFFF } : null;
    if (sysCfg) {
      for (const [b, nm] of [[sysCfg.sys, 'Rendszermemória'], [sysCfg.clk, 'Órajel-memória']]) if (b !== 0xFFFF && !(b >= 0 && b < AREA_SIZE[AREA.M])) errors.push({ where: 'device', msg: `${nm}: érvénytelen bájtcím (MB${b}).` });
      if (sysCfg.sys !== 0xFFFF && sysCfg.sys === sysCfg.clk) errors.push({ where: 'device', msg: 'A rendszer- és az órajel-memória nem lehet ugyanabban a bájtban.' });
    }
    const prof = PROFILES[dev.profile] || PROFILES['esp32c6-supermini'];
    const pinEntries = [], expEntries = [], maxTrace = prof.virtual ? MAX_TRACE_SIM : MAX_TRACE;
    const usedGpio = new Map();
    const usedAddr = new Map();
    let usedPfail = false;
    const aixList = [], mcpUsed = new Set();
    // szimulált CPU: a modulsor csatornái, GPIO nélkül – a programképbe nem kerülnek lábak
    if (prof.virtual) {
      for (const x of rackProblems(dev)) errors.push(Object.assign({ where: 'device', index: -1, block: 'Eszközkonfiguráció' }, x));
      for (const p of dev.pins || []) { const a = parseAddress(p.addr); if (a && a.offset < AREA_SIZE[a.area]) pinEntries.push([PIN_KIND[p.kind], a.offset, a.bit, 0, 0]); }
    }
    (prof.virtual ? [] : dev.pins || []).forEach((p, i) => {
      const kind = PIN_KIND[p.kind];
      const where = { where: 'device', index: i, block: 'Eszközkonfiguráció' };
      if (!kind) { errors.push(Object.assign({ msg: `${i + 1}. sor: ismeretlen típus.` }, where)); return; }
      if (kind === PIN_KIND.AIX) {
        // ADS1115-csatorna: nem GPIO, hanem I2C-cím + csatorna
        const a = parseAddress(p.addr);
        if (!a || a.area !== AREA.I || a.width !== 2 || a.offset + 1 >= AREA_SIZE[AREA.I]) { errors.push(Object.assign({ msg: `${i + 1}. sor: érvénytelen cím (${p.addr || 'üres'}), pl. %IW10 (az I terület ${AREA_SIZE[AREA.I]} bájtos).` }, where)); return; }
        if (usedAddr.has(a.text)) { errors.push(Object.assign({ msg: `${i + 1}. sor: a(z) ${a.text} cím kétszer szerepel.` }, where)); return; }
        const ch = p.ch | 0, ad = p.ads === undefined ? 0x48 : p.ads | 0;
        if (ch < 0 || ch > 3 || ad < 0x48 || ad > 0x4B) { errors.push(Object.assign({ msg: `${i + 1}. sor: érvénytelen ADS1115-csatorna.` }, where)); return; }
        const key = ad + ':' + ch;
        if (aixList.some((x) => x.key === key)) { errors.push(Object.assign({ msg: `${i + 1}. sor: az ADS1115 0x${ad.toString(16)} A${ch} csatornája kétszer szerepel.` }, where)); return; }
        if (aixList.length >= 16) { errors.push(Object.assign({ msg: `${i + 1}. sor: legfeljebb 16 külső analóg csatorna lehet.` }, where)); return; }
        usedAddr.set(a.text, i);
        const gain = parseFloat(String(p.gain === undefined || p.gain === '' ? 100 : p.gain).replace(',', '.'));
        const off = parseFloat(String(p.offsetMv === undefined || p.offsetMv === '' ? 0 : p.offsetMv).replace(',', '.'));
        if (!(gain >= 50 && gain <= 150) || !(off >= -2000 && off <= 2000)) { errors.push(Object.assign({ msg: `${i + 1}. sor: a kalibráció tartományon kívül (erősítés 50–150 %, nullpont ±2000 mV).` }, where)); return; }
        aixList.push({ key, ibyte: a.offset, ads: ad, ch, mode: AIX_MODES[p.mode] ? p.mode | 0 : 1, gain: Math.round(gain * 100), off: Math.round(off) });
        return;
      }
      if (isMcp(p)) {
        // I/O-bővítő csatornája: nem kerül a programképbe (a firmware még nem kezeli), a szimulátorban él
        const a = parseAddress(p.addr), ad = +p.mcp, ch = +p.ch, me = `${i + 1}. sor (I/O-bővítő 0x${ad.toString(16)} ${mcpChName(ch)})`;
        if (kind !== PIN_KIND.DI && kind !== PIN_KIND.DO) { errors.push(Object.assign({ msg: `${me}: csak digitális be- vagy kimenet lehet.` }, where)); return; }
        if (!(ad >= 0x20 && ad <= 0x27) || !(ch >= 0 && ch <= 15) || mcpUsed.has(ad + ':' + ch)) { errors.push(Object.assign({ msg: `${me}: érvénytelen vagy kétszer szereplő csatorna.` }, where)); return; }
        mcpUsed.add(ad + ':' + ch);
        if (!a || a.area !== (kind === PIN_KIND.DO ? AREA.Q : AREA.I) || a.width !== 0 || !checkAddrRange(a)) { errors.push(Object.assign({ msg: `${me}: érvénytelen cím (${p.addr || 'üres'}), pl. ${kind === PIN_KIND.DO ? '%Q2.0' : '%I2.0'}.` }, where)); return; }
        if (usedAddr.has(a.text)) { errors.push(Object.assign({ msg: `${me}: a(z) ${a.text} cím kétszer szerepel.` }, where)); return; }
        usedAddr.set(a.text, i);
        if (kind === PIN_KIND.DI && MCP_OUT_ONLY.includes(ch)) warnings.push(Object.assign({ msg: `${me}: ez a csatorna az MCP23017 újabb adatlapja szerint csak kimenet lehet – bemenetnek válassz másikat.` }, where));
        expEntries.push([kind, a.offset, a.bit, 0, 0]);
        return;
      }
      const g = parseInt(p.gpio, 10);
      if (!(g >= 0 && g <= 48)) { errors.push(Object.assign({ msg: `${i + 1}. sor: érvénytelen GPIO.` }, where)); return; }
      if (prof.reserved[g]) { errors.push(Object.assign({ msg: `${i + 1}. sor: a GPIO${g} foglalt (${prof.reserved[g]}), nem használható.` }, where)); return; }
      if (usedGpio.has(g)) { errors.push(Object.assign({ msg: `${i + 1}. sor: a GPIO${g} már a(z) ${usedGpio.get(g) + 1}. sorban is szerepel.` }, where)); return; }
      usedGpio.set(g, i);
      if (prof.gpios.indexOf(g) < 0) warnings.push(Object.assign({ msg: `${i + 1}. sor: a GPIO${g} nem szerepel a(z) ${prof.name} kivezetései között.` }, where));
      if (kind === PIN_KIND.DO && prof.inputOnly && prof.inputOnly.indexOf(g) >= 0) { errors.push(Object.assign({ msg: `${i + 1}. sor: a GPIO${g} csak bemenet lehet.` }, where)); return; }
      if (kind === PIN_KIND.AI && prof.adc.indexOf(g) < 0) { errors.push(Object.assign({ msg: `${i + 1}. sor: a GPIO${g} nem analóg (ADC) láb. Használható: ${prof.adc.join(', ')}.` }, where)); return; }
      let byte = 0, bit = 0;
      if (kind === PIN_KIND.PFAIL) {
        if (usedPfail) { errors.push(Object.assign({ msg: `${i + 1}. sor: csak egy tápkimaradás-érzékelő láb lehet.` }, where)); return; }
        usedPfail = true;
      }
      if (kind !== PIN_KIND.STATUS && kind !== PIN_KIND.PFAIL) {
        const a = parseAddress(p.addr);
        const wantArea = kind === PIN_KIND.DO ? AREA.Q : AREA.I;
        if (!a || a.area !== wantArea || (kind === PIN_KIND.AI ? a.width !== 2 : a.width !== 0)) {
          const ex = kind === PIN_KIND.DO ? '%Q0.0' : kind === PIN_KIND.AI ? '%IW2' : '%I0.0';
          errors.push(Object.assign({ msg: `${i + 1}. sor: érvénytelen cím (${p.addr || 'üres'}), pl. ${ex}.` }, where));
          return;
        }
        const key = a.text;
        if (usedAddr.has(key)) { errors.push(Object.assign({ msg: `${i + 1}. sor: a(z) ${key} cím kétszer szerepel.` }, where)); return; }
        usedAddr.set(key, i);
        byte = a.offset; bit = a.bit;
      }
      if (prof.bootNoise && prof.bootNoise[g] && kind === PIN_KIND.DO) warnings.push(Object.assign({ msg: `${i + 1}. sor: GPIO${g}: ${prof.bootNoise[g]}.` }, where));
      if (prof.strapping.indexOf(g) >= 0 && kind === PIN_KIND.DO && !(prof.safeOut || []).includes(g)) warnings.push(Object.assign({ msg: `${i + 1}. sor: a GPIO${g} rendszerindító (strapping) láb – kimenetként óvatosan.` }, where));
      const filt = kind === PIN_KIND.DI || kind === PIN_KIND.PFAIL ? filterIndex(p.filter) : 0;
      const flags = (p.invert ? 1 : 0) | (p.pullup ? 2 : 0) | (filt << 2);
      pinEntries.push([kind, byte, bit, g, flags]);
    });

    // I2C lábak (csak ha van külső analóg csatorna)
    let i2c = null;
    if (aixList.length || mcpUsed.size) {
      i2c = i2cPinsOf(dev);
      const where = { where: 'device', index: -1, block: 'Eszközkonfiguráció' };
      for (const [nm, g] of [['SDA', +i2c.sda], ['SCL', +i2c.scl]]) {
        if (!(g >= 0 && g <= 48) || prof.reserved[g]) errors.push(Object.assign({ msg: `I2C ${nm}: a GPIO${g} nem használható.` }, where));
        else if (usedGpio.has(g)) errors.push(Object.assign({ msg: `I2C ${nm}: a GPIO${g} már a(z) ${usedGpio.get(g) + 1}. sorban is szerepel.` }, where));
      }
      if (+i2c.sda === +i2c.scl) errors.push(Object.assign({ msg: 'Az I2C SDA és SCL lába nem lehet ugyanaz.' }, where));
    }
    if (mcpUsed.size) warnings.push({ where: 'device', index: -1, block: 'Eszközkonfiguráció', msg: 'I/O-bővítő (MCP23017): a firmware még nem kezeli. A szimulátorban működik, valódi lapon a be- és kimenetei nem élnek.' });
    // W5500-as Ethernet-bővítő (nyers lap): lábütközések (a programképbe az 'ETH1' függelék kerül)
    const w5 = isRaw(dev) && dev.w5500 ? dev.w5500 : null;
    if (w5) {
      const where = { where: 'device', index: -1, block: 'Eszközkonfiguráció', ext: 'eth' }, seen = new Set(), rs = busPinsOf(Object.assign({}, dev, { w5500: null, pins: [] }), masterRtu(ctx, dev));
      for (const [k, n] of ETH_LINES) {
        const g = parseInt(w5[k], 10);
        if (!prof.gpios.includes(g) || prof.reserved[g]) errors.push(Object.assign({ msg: `Ethernet ${n}: a GPIO${isNaN(g) ? '?' : g} nem használható.` }, where));
        else if (k !== 'miso' && (prof.inputOnly || []).includes(g)) errors.push(Object.assign({ msg: `Ethernet ${n}: a GPIO${g} csak bemenet lehet.` }, where));
        else if (usedGpio.has(g)) errors.push(Object.assign({ msg: `Ethernet ${n}: a GPIO${g} már a lábkiosztás ${usedGpio.get(g) + 1}. sorában szerepel.` }, where));
        else if (i2c && (g === +i2c.sda || g === +i2c.scl)) errors.push(Object.assign({ msg: `Ethernet ${n}: a GPIO${g} az I2C lába.` }, where));
        else if (rs.has(g)) errors.push(Object.assign({ msg: `Ethernet ${n}: a GPIO${g} az RS485 lába.` }, where));
        else if (seen.has(g)) errors.push(Object.assign({ msg: `Ethernet ${n}: a GPIO${g} kétszer szerepel.` }, where));
        else if (k !== 'cs' && prof.strapping.includes(g)) warnings.push(Object.assign({ msg: `Ethernet ${n}: a GPIO${g} rendszerindító (strapping) láb.` }, where));
        seen.add(g);
      }
    }
    if (!prof.virtual && hasEth(dev) && !ethOnDevice(dev)) warnings.push({ where: 'device', index: -1, block: 'Eszközkonfiguráció', msg: ethPinsOf(dev)
      ? `Vezetékes Ethernet (W5500): az ${prof.chip} firmware-ébe a meghajtója nem fér bele. A szimulátorban működik, valódi lapon ESP32-S3 vagy ESP32 (WROOM) kell hozzá; ezen a lapon a WiFi használható.`
      : 'Vezetékes Ethernet: ennek a CPU-típusnak még nincs végleges lábkiosztása. A szimulátorban működik, valódi lapon addig a WiFi használható.' });


    // Modbus RTU master (RS485)
    let modbus = null;
    const fieldItems = (ctx && ctx.fieldItems) || [];
    const fieldScale = (ctx && ctx.fieldScale) || [];
    if (ctx && ctx.fieldErrors) for (const fe of ctx.fieldErrors) (fe.warn ? warnings : errors).push(Object.assign({ where: 'modbus', index: -1, block: 'Hálózat' }, fe));
    const manualOn = !!(dev.modbus && dev.modbus.enabled);
    // TáltosBus (0.6.0): az RS485-port vagy vezérlő (master: tételek, PUT/GET RS485-ön), vagy eszköz (slave: Modbus-szerver)
    const srvCfg = mbServerOf(dev);
    const rtuPg = ((ctx && ctx.pgConns) || []).filter((c) => c.kind === 1);
    const masterUse = manualOn || fieldItems.length > 0 || rtuPg.length > 0;
    let rtuSlavePort = null;
    if (masterUse && srvCfg.rtu) errors.push({ where: 'modbus', index: -1, block: 'Eszközkonfiguráció', msg: 'Az RS485-port (TáltosBus) egyszerre nem lehet vezérlő (master) és eszköz (slave): vagy kapcsold ki a TáltosBus-eszköz módot, vagy vedd le a buszról a kötött eszközöket / RS485-ös PUT/GET-kapcsolatokat.' });
    if ((masterUse || srvCfg.rtu) && !hasRs485(dev)) errors.push({ where: 'modbus', index: -1, block: 'Eszközkonfiguráció', msg: `A(z) ${(catalogOf(dev) || {}).name || 'CPU'} típusnak nincs RS485-portja (Modbus RTU) – válts az ipari kommunikációs változatra (${(catalogOf(dev) || {}).name || ''}C) az Eszközkonfigurációban.` });
    if (masterUse || srvCfg.rtu) {
      // a soros port beállítása a PLC-é; a hálózati nézetből kötött eszközök a kézi tételek után jönnek
      const mbc = Object.assign(modbusDefaults(dev.profile), dev.modbus || {});
      const where = { where: 'modbus', index: -1, block: 'Eszközkonfiguráció' };
      const hasDe = !(mbc.de === undefined || mbc.de === null || mbc.de === '' || +mbc.de < 0);
      const seen = new Set();
      for (const [nm, gv] of [['TX', mbc.tx], ['RX', mbc.rx]].concat(hasDe ? [['DE', mbc.de]] : [])) {
        const g = parseInt(gv, 10);
        if (!(g >= 0 && g <= 48) || prof.reserved[g]) errors.push(Object.assign({ msg: `Modbus ${nm}: a GPIO${isNaN(g) ? '?' : g} nem használható${prof.reserved[g] ? ' (' + prof.reserved[g] + ')' : ''}.` }, where));
        else if (usedGpio.has(g)) errors.push(Object.assign({ msg: `Modbus ${nm}: a GPIO${g} már a lábkiosztás ${usedGpio.get(g) + 1}. sorában szerepel – töröld onnan, vagy válassz másik lábat.` }, where));
        else if (i2c && (g === +i2c.sda || g === +i2c.scl)) errors.push(Object.assign({ msg: `Modbus ${nm}: a GPIO${g} az I2C lába.` }, where));
        else if (seen.has(g)) errors.push(Object.assign({ msg: 'Modbus: a TX, RX és DE lába különböző legyen.' }, where));
        else if (prof.strapping.indexOf(g) >= 0) warnings.push(Object.assign({ msg: `Modbus ${nm}: a GPIO${g} rendszerindító (strapping) láb.` }, where));
        seen.add(g);
      }
      const baudIdx = MB_BAUDS.indexOf(+mbc.baud || 9600);
      if (baudIdx < 0) errors.push(Object.assign({ msg: `Modbus: nem támogatott sebesség (${mbc.baud}).` }, where));
      const fmt = Math.max(0, MB_FORMATS.indexOf(mbc.format || '8N1'));
      const tmo = Math.max(20, Math.min(5000, Math.round(+mbc.timeoutMs) || 300));
      // az I-terület foglaltsága (DI-bájtok, analóg szavak) – a Modbus-adat nem írhatja felül a lábak értékét
      const iUse = new Map();
      for (const pe of pinEntries.concat(expEntries)) { if (pe[0] === PIN_KIND.DI) iUse.set(pe[1], 'DI %I' + pe[1] + '.x'); if (pe[0] === PIN_KIND.AI) { iUse.set(pe[1], 'AI %IW' + pe[1]); iUse.set(pe[1] + 1, 'AI %IW' + pe[1]); } }
      for (const x of aixList) { iUse.set(x.ibyte, 'ADS1115 %IW' + x.ibyte); iUse.set(x.ibyte + 1, 'ADS1115 %IW' + x.ibyte); }
      const qUse = new Set(pinEntries.concat(expEntries).filter((pe) => pe[0] === PIN_KIND.DO).map((pe) => pe[1]));
      const items = [];
      const manual = manualOn && Array.isArray(mbc.items) ? mbc.items : [];
      const list = masterUse ? manual.concat(fieldItems) : [];
      if (list.length > 16) errors.push(Object.assign({ msg: `Modbus: legfeljebb 16 lekérdezés lehet (most ${list.length}: ${manual.length} kézi tétel + ${fieldItems.length} a hálózati eszközökből).` }, where));
      if (!list.length && !rtuPg.length && masterUse) warnings.push(Object.assign({ msg: 'Modbus: nincs egy tétel sem – a soros port nem indul el.' }, where));
      list.slice(0, 16).forEach((it, k) => {
        const fd = it.dev ? it : null;
        const w = fd ? { where: 'modbus', index: -1, device: fd.dev, block: 'Hálózat' } : { where: 'modbus', index: k, block: 'Eszközkonfiguráció' };
        const E = (m) => errors.push(Object.assign({ msg: (fd ? `${fd.devName}: ` : `Modbus ${k + 1}. tétel: `) + m }, w));
        const fc = +it.fc, slave = +it.slave, reg = +it.reg;
        if (!MB_FUNCS[fc] && !(fc === 80 && fd && fd.panel)) return E('ismeretlen funkciókód.');
        if (!(slave >= 1 && slave <= 247) || slave !== Math.round(slave)) return E('a slave-cím 1 és 247 között lehet.');
        if (fc === 80) {
          // HMI-panel: ciklikus adatcsere a HMI-változókkal (a regisztereket a firmware a HMI-változótáblából számolja)
          let pst = 0xFFFF;
          if (it.status) {
            const sa = parseAddress(it.status);
            if (!sa || sa.area !== AREA.I || sa.width !== 1) return E(`érvénytelen állapotbájt-cím (${it.status}), pl. %IB45.`);
            if (iUse.has(sa.offset)) return E(`az állapotbájt (%IB${sa.offset}) már foglalt: ${iUse.get(sa.offset)}.`);
            iUse.set(sa.offset, fd.devName + ' állapota'); pst = sa.offset;
          }
          items.push({ slave, fc: 80, reg: 0, qty: 0, off: 0, st: pst, per: Math.max(50, Math.min(60000, Math.round(+it.periodMs) || 200)) });
          rtuPanels.push(fd);
          return;
        }
        if (!(reg >= 0 && reg <= 65535) || reg !== Math.round(reg)) return E('a regisztercím 0 és 65535 között lehet.');
        const qty = fc === 6 ? 1 : Math.round(+it.qty || 1);
        const maxQ = fc === 16 ? 16 : 32;
        if (!(qty >= 1 && qty <= maxQ)) return E(`a darabszám 1 és ${maxQ} között lehet.`);
        const wr = mbIsWrite(fc);
        const a = parseAddress(it.addr);
        if (!a || a.area !== (wr ? AREA.Q : AREA.I) || a.width !== 2) return E(`érvénytelen cím (${it.addr || 'üres'}) – ${wr ? 'írásnál a kimeneti területről: pl. %QW10' : 'olvasásnál a bemeneti területre: pl. %IW20'}.`);
        if (a.offset + qty * 2 > AREA_SIZE[wr ? AREA.Q : AREA.I]) return E(`a(z) ${qty} regiszter (${qty * 2} bájt) nem fér el a(z) ${a.text} címtől.`);
        let st = 0xFFFF;
        if (it.status !== undefined && it.status !== null && String(it.status).trim() !== '') {
          const sa = parseAddress(it.status);
          if (!sa || sa.area !== AREA.I || sa.width !== 1) return E(`érvénytelen állapotbájt-cím (${it.status}), pl. %IB40.`);
          st = sa.offset;
        }
        const who = fd ? fd.devName : `Modbus ${k + 1}. tétel`;
        if (!wr) for (let b = a.offset; b < a.offset + qty * 2; b++) { if (iUse.has(b)) return E(`a(z) %IB${b} bájtot már használja: ${iUse.get(b)}.`); }
        if (!wr) for (let b = a.offset; b < a.offset + qty * 2; b++) iUse.set(b, who);
        if (st !== 0xFFFF && iUse.has(st) && !(fd && fd.link && iUse.get(st) === who + ' állapota')) return E(`az állapotbájt (%IB${st}) már foglalt: ${iUse.get(st)}.`);
        if (st !== 0xFFFF) iUse.set(st, who + ' állapota');
        if (wr) for (let b = a.offset; b < a.offset + qty * 2; b++) if (qUse.has(b)) { warnings.push(Object.assign({ msg: `${who}: a(z) %QB${b} digitális kimenetek bájtja is – a kimenetek állapota megy ki a buszra.` }, w)); break; }
        const per = Math.max(50, Math.min(60000, Math.round(+it.periodMs) || 1000));
        items.push({ slave, fc, reg, qty, off: a.offset, st, per });
      });
      if (masterUse) modbus = { tx: +mbc.tx, rx: +mbc.rx, de: hasDe ? +mbc.de : 0xFF, baudIdx: Math.max(0, baudIdx), fmt, tmo, items, iUse };
      else rtuSlavePort = { tx: +mbc.tx, rx: +mbc.rx, de: hasDe ? +mbc.de : 0xFF, baudIdx: Math.max(0, baudIdx), fmt, iUse };
    }

    // --- Blokkok ---
    normalizeProject(project);
    const allBlocks = project.blocks;
    const codeBlocks = allBlocks.filter((b) => b.type === 'OB' || b.type === 'FC' || b.type === 'FB');
    const dbBlocks = allBlocks.filter((b) => b.type === 'DB');
    const sysDbNames = new Set(dbBlocks.filter((b) => b.instanceOf && SYS_INST_RE.test(String(b.instanceOf))).map((b) => String(b.name).toLowerCase()));
    const byName = new Map();
    const numUsed = new Map();
    for (const b of allBlocks) {
      if (!/^[A-Za-z_áéíóöőúüűÁÉÍÓÖŐÚÜŰ][\wáéíóöőúüűÁÉÍÓÖŐÚÜŰ]*$/.test(b.name || '')) errors.push({ block: b.name, blockId: b.id, msg: `Érvénytelen blokknév: "${b.name}" (betűvel kezdődjön; betű, szám, aláhúzás).` });
      const k = String(b.name || '').toLowerCase();
      if (byName.has(k)) errors.push({ block: b.name, blockId: b.id, msg: `A(z) "${b.name}" blokknév többször szerepel.` });
      byName.set(k, b);
      if (sym.map.has(k)) warnings.push({ block: b.name, blockId: b.id, msg: `A(z) "${b.name}" blokk neve megegyezik egy PLC-változó nevével.` });
      const nk = b.type + b.number;
      if (numUsed.has(nk)) errors.push({ block: b.name, blockId: b.id, msg: `${b.type}${b.number} szám kétszer szerepel (${numUsed.get(nk)}, ${b.name}).` });
      numUsed.set(nk, b.name);
      if (b.type === 'OB' && !obKindOf(b)) errors.push({ block: b.name, blockId: b.id, msg: `${b.name}: OB${b.number} – ilyen szervezőblokk nincs (OB1 főciklus, OB100 indítás, OB20–23 késleltetett, OB30–38 ciklikus, OB40–47 hardveres megszakítás, OB80 időhiba).` });
      if (obKindOf(b) === 'cyclic') {
        const c = obCycleOf(b);
        if (c.cycleMs < 1 || c.cycleMs > 60000) errors.push({ block: b.name, blockId: b.id, msg: `${b.name}: a ciklusidő 1 … 60000 ms lehet.` });
        if (c.phaseMs >= c.cycleMs) errors.push({ block: b.name, blockId: b.id, msg: `${b.name}: a fáziseltolás kisebb legyen a ciklusidőnél.` });
      }
      if (b.type === 'OB' && b.prio !== undefined && obKindOf(b) && OB_KINDS[obKindOf(b)].prio && obKindOf(b) !== 'timeerr' && !((b.prio | 0) >= 2 && (b.prio | 0) <= 24)) errors.push({ block: b.name, blockId: b.id, msg: `${b.name}: a prioritás 2 … 24 lehet.` });
    }
    const main = codeBlocks.find((b) => b.type === 'OB' && b.number === 1);
    if (!main) errors.push({ msg: 'Hiányzik a Main [OB1] blokk.' });
    const startup = codeBlocks.find((b) => b.type === 'OB' && b.number === 100);
    const ifl = new Map();
    // az FB-típusú Static (multipéldány) mérete a belső FB fordításától függ: előbb ideiglenes elrendezés, a végleges az 1. menet után
    fbInstSizes.clear(); stCache.clear();
    for (const b of codeBlocks) ifl.set(b.id, layoutIface(b, []));

    // --- közös fordítási állapot ---
    let maxM = 0;
    if (sysCfg) for (const b of [sysCfg.sys, sysCfg.clk]) if (b !== 0xFFFF) maxM = Math.max(maxM, b + 1);
    const noteUse = (o) => {
      if (o && o.kind === 'mem' && o.area === AREA.M) maxM = Math.max(maxM, o.offset + Math.max(1, TYPE_SIZE[o.type]));
    };
    // Példány lefoglalása: FB-ben a példány-DB-ben (0x8000 jelző), egyébként a rejtett X területen
    function allocInstance(st, fb, blk, key, name, kind, size, dt, preEl) {
      let off, code;
      if (fb) { fb.top = (fb.top + 3) & ~3; off = fb.top; fb.top += size; code = 0x8000 | off; }
      else { off = st.allocX(size); code = off; }
      const ent = { offset: off, code, kind, name, blockId: blk.id, rel: !!fb, dt: dt || '', preEl };
      (fb ? fb.instances : st.instances).set(key, ent);
      return ent;
    }
    // A blokk példányainak előzetes lefoglalása (hogy a "Példány".Q / .ET hivatkozás a doboz előtt is működjön)
    function preallocInstances(blk, st, fb) {
      for (const net of blk.networks || []) if (net && net.root) walk(net.root, (el) => {
        let kind = null, size = 0, dt = '';
        if (el.t === 'B' && BOX[el.k] && BOX[el.k].inst) { kind = el.k; size = BOX[el.k].inst; dt = el.dt || BOX[el.k].dt || ''; }
        else if (el.t === 'O' && COILS[el.k] && COILS[el.k].timer) { kind = el.k; size = BOX[el.k].inst; }
        const name = String(el.inst || '').trim();
        if (!kind || !name) return;
        if (sysInstKind(kind) && (name[0] === '#' || /[".]/.test(name) || sysDbNames.has(name.toLowerCase()))) return;   // látható példány
        const key = name.toLowerCase();
        if ((fb ? fb.instances : st.instances).has(key)) return;
        allocInstance(st, fb, blk, key, name, kind, size, dt, el.id);
      });
    }
    function newShared() {
      const st = { e: new Emitter(), traceMap: {}, traceCount: 0, instances: new Map(), xTop: 0, hiddenBase: -1, hiddenBits: 0, calls: [], instList: [], pgIds: new Set(), pgDyn: false, kbase: 0, ktop: 0, kpool: [], kmap: new Map() };
      st.allocX = (size) => { st.xTop = (st.xTop + 3) & ~3; const o = st.xTop; st.xTop += size; return o; };
      return st;
    }

    // Egy kódblokk (OB/FC/FB) fordítása az adott közös állapotba
    function compileBlock(blk, st, symCtx, errs, warns) {
      const e = st.e;
      const lay = ifl.get(blk.id);
      const isFB = blk.type === 'FB';
      const fb = isFB ? { top: lay.instSize, instances: new Map(), hBase: -1, hBits: 0 } : null;
      const ctx = Object.assign({}, symCtx, { locals: lay.locals, insts: isFB ? fb.instances : st.instances, gInsts: st.instances });
      const allocHiddenBit = () => {
        if (isFB) {
          if (fb.hBase < 0 || fb.hBits >= 32) { fb.top = (fb.top + 3) & ~3; fb.hBase = fb.top; fb.top += 4; fb.hBits = 0; }
          const r = { kind: 'mem', type: T.BOOL, area: AREA.DI, offset: fb.hBase + (fb.hBits >> 3), bit: fb.hBits & 7 };
          fb.hBits++;
          return r;
        }
        if (st.hiddenBase < 0 || st.hiddenBits >= 32) { st.hiddenBase = st.allocX(4); st.hiddenBits = 0; }
        const r = { kind: 'mem', type: T.BOOL, area: AREA.X, offset: st.hiddenBase + (st.hiddenBits >> 3), bit: st.hiddenBits & 7 };
        st.hiddenBits++;
        return r;
      };
      if (isFB) preallocInstances(blk, st, fb);
      const jumpPatches = [];
      const labels = new Map();
      const nets = blk.networks || [];
      const bname = blk.name;
      const err = (ni, el, msg, pin) => errs.push({ block: bname, blockId: blk.id, network: ni, elem: el && el.id, pin, msg: `${bname}, ${ni + 1}. hálózat: ${msg}` });
      const warn = (ni, el, msg) => warns.push({ block: bname, blockId: blk.id, network: ni, elem: el && el.id, msg: `${bname}, ${ni + 1}. hálózat: ${msg}` });

      nets.forEach((net, ni) => {
        if (net.label) {
          const L = net.label.trim().toUpperCase();
          if (!/^[A-Z_][A-Z0-9_]{0,3}$/.test(L)) err(ni, null, `érvénytelen címke "${net.label}" (max. 4 karakter, betűvel kezdődik).`);
          else if (labels.has(L)) err(ni, null, `a(z) "${L}" címke már létezik.`);
          else labels.set(L, -1);
        }
      });

      // Időzítő/számláló/él-példány: a meglévőt adja vissza (előre lefoglalt vagy közös), különben újat foglal
      // TIA-szerű, látható példány (Studio 0.16.0, fw 0.14.0): az időzítő/számláló/él példány-DB-je (D, abszolút: 0x4000 | cím),
      // FB-ben Static változó (#IEC_Timer_0_Instance – a példány-DB-ben: 0x8000 | eltolás), vagy globális DB tagja ("Adat".T1)
      function visibleInstance(ni, el, nameRaw, dtName, title) {
        const name = String(nameRaw || '').trim();
        if (!name) return null;
        let s0 = null, area = -1, off = 0;
        const dbm = /^"?([^".#[\]]+)"?$/.exec(name);
        if (dbm && symCtx.dbs) {
          const info = symCtx.dbs.get(dbm[1].trim().toLowerCase());
          if (info && info.sysInst) { s0 = info.sysInst; area = AREA.D; off = info.base; }
          else if (info) { err(ni, el, `${title}: a(z) "${info.name}" nem időzítő / számláló / él példány-DB-je.`, 'inst'); return { code: 0xFFFF }; }
        }
        if (!s0 && (name[0] === '#' || name.indexOf('.') > 0)) {
          const o = parseOperand(name, ctx);
          if (o && !o.error && o.kind === 'mem' && o.st && o.st.inst && o.st.inst.kind !== 'fb' && !o.dyn) { s0 = o.st; area = o.area; off = o.offset; }
          else { err(ni, el, `${title}: a(z) "${name}" nem ${sysInstTypeFor(el.k, dtName) || 'példány'} típusú változó.`, 'inst'); return { code: 0xFFFF }; }
        }
        if (!s0) return null;
        if (!sysInstFits(s0.inst, el.k, dtName)) err(ni, el, `${title}: a(z) "${name}" típusa ${s0.name}, ehhez az utasításhoz ${sysInstTypeFor(el.k, dtName)} kell.`, 'inst');
        if (area !== AREA.DI && area !== AREA.D) { err(ni, el, `${title}: a példány csak adatblokkban vagy az FB Static részében lehet.`, 'inst'); return { code: 0xFFFF }; }
        st.fw0140 = true;
        return { code: area === AREA.DI ? 0x8000 | off : 0x4000 | off, pt: s0.inst.kind === 'timer', kind: el.k, name, visible: true };
      }
      let lastInstPt = false;
      function instanceFor(ni, el, kind, size, nameRaw, dtName) {
        let name = String(nameRaw || '').trim();
        const title = el.t === 'O' ? `-(${el.k})-` : (BOX[el.k] || {}).title || el.k;
        lastInstPt = false;
        if (sysInstKind(el.k)) { const vis = visibleInstance(ni, el, name, dtName, title); if (vis) { lastInstPt = !!vis.pt; return vis.code; } }
        if (!name) { err(ni, el, `${title}: hiányzik a példány (instance) neve.`, 'inst'); name = '__auto_' + el.id; }
        const key = name.toLowerCase();
        const pool = isFB ? fb.instances : st.instances;
        if (pool.has(key)) {
          const ex = pool.get(key);
          if (ex.preEl === el.id) { ex.preEl = null; return ex.code; }
          if (ex.kind !== kind) err(ni, el, `A(z) "${name}" példányt már egy ${ex.kind} használja.`, 'inst');
          else warn(ni, el, `A(z) "${name}" példány többször is szerepel – közös állapotot használnak.`);
          return ex.code;
        }
        return allocInstance(st, isFB ? fb : null, blk, key, name, kind, size, dtName, null).code;
      }
      function findInstance(name) {
        const key = String(name || '').trim().toLowerCase();
        return (isFB && fb.instances.get(key)) || st.instances.get(key) || null;
      }
      // Változó indexű tömbelemek (és a határt ellenőrző blokkmásolás elemei): OP_IDX az utasítás előtt, résenként
      function prepIdx(ni, el, list) {
        let k = 0;
        for (const o of list) {
          if (!o || o.kind !== 'mem' || !o.elemOf || !(o.dyn || o.forceIdx)) continue;
          if (k >= IDX_SLOTS) { err(ni, el, `Egy utasításban legfeljebb ${IDX_SLOTS} változó indexű tömbelem lehet.`); continue; }
          const a = o.elemOf;
          e.u8(OP.IDX); e.u8(k); e.u8(a.area); e.u16(a.offset); e.u8(a.bit || 0); e.u8(a.strideBits || arrayStrideBits(a.type));
          e.u16(a.arr.lo & 0xFFFF); e.u16(a.arr.hi & 0xFFFF);
          e.operand(o.dyn ? o.index : { kind: 'const', type: T.DINT, value: o.index });
          o.slot = k++;
          st.fw041 = true;
        }
      }
      function emitBox(id, dt, dt2, inst, ops, tail, ni, el) {
        prepIdx(ni, el, ops);
        if (id >= 90) st.fw040 = true;
        if (isNewVmType(dt) || isNewVmType(dt2)) e.fw0100 = true;
        // S_CONV: a Char saját kóddal (16) megy, hogy a VM megkülönböztesse a USInt-től
        const keepT = id === BOX.S_CONV.id || (id >= BOX.T_CONV.id && id <= BOX.TIME_TCK.id) || dt === DTL_T;
        e.u8(OP.BOX); e.u8(id); e.u8(keepT ? dt : vmT(dt)); e.u8(keepT ? dt2 : vmT(dt2)); e.u16(inst); e.u8(ops.length);
        ops.forEach((o) => e.operand(o));
        if (tail) { e.u8(tail.length); tail.forEach((x) => e.u8(x)); }
      }
      // MOVE struktúrával (azonos PLC-adattípus / szerkezet): bájtonkénti blokkmásolásra fordul (MOVE_BLK Byte) – új firmware nem kell
      function compileStructMove(ni, el, pins) {
        const src = parseOperand(pins.IN, ctx);
        const dst = parseOperand(pins.OUT1, ctx);
        if (!(src && src.st) && !(dst && dst.st)) return false;
        if (src.error || dst.error) { err(ni, el, 'MOVE: ' + (src.error || dst.error), src.error ? 'IN' : 'OUT1'); return true; }
        if (!src.st || !dst.st) { err(ni, el, `MOVE: struktúrát csak azonos típusú struktúrába lehet másolni (${src.st ? src.st.name : TYPE_NAME[src.type]} → ${dst.st ? dst.st.name : TYPE_NAME[dst.type]}).`, src.st ? 'OUT1' : 'IN'); return true; }
        if (src.st.key !== dst.st.key) { err(ni, el, `MOVE: eltérő adattípus (${src.st.name} → ${dst.st.name}).`, 'OUT1'); return true; }
        if (src.dyn || dst.dyn) { err(ni, el, 'MOVE: változó indexű struktúraelem egészben nem másolható – használj állandó indexet vagy tagonkénti MOVE-ot.', src.dyn ? 'IN' : 'OUT1'); return true; }
        if (dst.readOnly) { err(ni, el, 'MOVE: a cél csak olvasható.', 'OUT1'); return true; }
        for (const k of Object.keys(pins)) if (/^OUT\d+$/.test(k) && k !== 'OUT1' && String(pins[k] || '').trim()) err(ni, el, 'MOVE: struktúránál csak egy kimenet (OUT1) lehet.', k);
        const asByte = (o) => Object.assign({}, o, { type: T.BYTE, st: undefined });
        const a = asByte(src), c = asByte(dst);
        noteUse(src); noteUse(dst);
        st.fw040 = true;
        emitBox(BOX.MOVE_BLK.id, T.BYTE, 0, 0xFFFF, [a, { kind: 'const', type: T.INT, value: src.st.size }, c], null, ni, el);
        trace(el);
        return true;
      }
      // JMP_LIST / SWITCH: meglévő opkódokra fordul (összehasonlítás + JMP célonként) – új firmware nem kell
      function compileJump(ni, el, b, dt) {
        const pins = el.pins || {};
        const isSw = b.key === 'SWITCH';
        const kt = isSw ? dt : T.INT;
        const kOp = String(pins.K || '').trim() ? operandFor(ni, el, pins.K, kt, 'K') : (err(ni, el, `${b.title}: a K láb nincs bekötve.`, 'K'), null);
        const target = (pn) => {
          const L = String(pins[pn] || '').trim().toUpperCase();
          if (!L) return null;
          if (!labels.has(L)) { err(ni, el, `${b.title}: nem létező ugrási címke a(z) ${pn} lábon: "${pins[pn]}".`, pn); return null; }
          return L;
        };
        const jmp = (L) => { e.u8(OP.JMP); jumpPatches.push({ at: e.pos, label: L }); e.u16(0); };
        let any = false;
        for (let i = 0; i < b.n; i++) {
          const L = target('DEST' + i);
          let v, cmpKey = 'CMP_EQ';
          if (isSw) {
            cmpKey = SWITCH_CMP_BOX[switchCmpOf(el, i)];
            const txt = pins['IN' + i];
            if (!String(txt || '').trim()) { if (L) err(ni, el, `SWITCH: az IN${i} láb (az összehasonlítás értéke) nincs bekötve.`, 'IN' + i); continue; }
            v = operandFor(ni, el, txt, dt, 'IN' + i);
          } else v = { kind: 'const', type: T.INT, value: i };
          if (!L) continue;
          any = true;
          e.u8(OP.DUP);
          emitBox(BOX[cmpKey].id, kt, 0, 0xFFFF, [kOp, v], null, ni, el);
          jmp(L);
          e.u8(OP.DROP);
        }
        if (isSw) { const L = target('ELSE'); if (L) { any = true; jmp(L); } }
        if (!any) err(ni, el, `${b.title}: nincs megadva egyetlen ugrási cél (címke) sem.`);
        trace(el);
      }

      // helyi terület P#-mutatóval (GET/PUT RD_i / SD_i, DPRD_DAT / DPWR_DAT RECORD) → { loc, len, bit } vagy null (hiba jelezve)
      function ptrArea(ni, el, title, ln, text) {
        const lp = parsePtr(text), E = (m) => { err(ni, el, `${title}: ${ln}: ${m}`, ln); return null; };
        if (lp.error) return E(lp.error + '.');
        let base = 0;
        if (lp.area === AREA.D) {
          const di = ctx.dbByNum && ctx.dbByNum.get(lp.db);
          if (!di) return E(`nincs DB${lp.db} adatblokk.`);
          if (di.optimized) return E(`a(z) "${di.name}" [DB${lp.db}] optimalizált elérésű, P#-mutatóval nem címezhető – kapcsold ki az optimalizált elérést, vagy adj meg egy változót.`);
          if (lp.off + lp.len > di.size) return E(`${lp.isBit ? 'a bit' : `a terület (${lp.len} bájt)`} kilóg a DB${lp.db}-ből (${di.size} bájt).`);
          base = di.base;
        } else if (lp.off + lp.len > AREA_SIZE[lp.area]) return E(`${lp.isBit ? 'a bit' : 'a terület'} kilóg a memóriaterületből.`);
        return { loc: { kind: 'mem', type: lp.isBit ? T.BOOL : T.BYTE, area: lp.area, offset: base + lp.off, bit: lp.isBit ? lp.bit : 0 }, len: lp.len, bit: !!lp.isBit };
      }
      // DPRD_DAT / DPWR_DAT (Studio 0.23.0, fw 0.15.0). Operandusok: LADDR, RET_VAL, a RECORD kezdőcíme (bájt), a RECORD hossza (K)
      function compileDp(ni, el, b) {
        const pins = el.pins || {}, rd = b.key === 'DPRD_DAT', txt = String(pins.RECORD || '').trim();
        const la = String(pins.LADDR || '').trim() ? operandFor(ni, el, pins.LADDR, T.UINT, 'LADDR') : (err(ni, el, `${b.title}: a LADDR láb (az eszköz hardverazonosítója) nincs bekötve.`, 'LADDR'), null);
        const rv = String(pins.RET_VAL || '').trim() ? operandFor(ni, el, pins.RET_VAL, T.INT, 'RET_VAL', { writable: true }) : null;
        let loc = null, len = 0;
        const bad = (m) => err(ni, el, `${b.title}: RECORD: ${m}`, 'RECORD');
        if (!txt) err(ni, el, `${b.title}: a RECORD láb (az adatok helye) nincs bekötve.`, 'RECORD');
        else if (/^P#/i.test(txt)) { const x = ptrArea(ni, el, b.title, 'RECORD', txt); if (x && x.bit) bad('legalább egy bájtos terület kell.'); else if (x) { loc = x.loc; len = x.len; } }
        else {
          let o = parseOperandRaw(txt, ctx);
          if (o.error || !o.arr) o = parseOperand(txt, ctx);
          if (o.error) bad(o.error);
          else if (o.kind !== 'mem') bad('memóriaterület kell (struktúra, tömb vagy változó), nem állandó.');
          else if (o.dyn) bad('változó indexű tömbelem nem köthető.');
          else if (o.type === T.STRING) bad('String nem köthető.');
          else if (o.type === T.BOOL) bad(o.arr ? 'Bool-tömb nem köthető, bájtos terület kell.' : 'egyetlen bit nem köthető, bájtos terület kell.');
          else if (rd && o.readOnly) bad('csak olvasható.');
          else { len = (o.st ? o.st.size : TYPE_SIZE[o.type]) * (o.arr ? o.arr.n : 1); loc = { kind: 'mem', type: T.BYTE, area: o.area, offset: o.offset, bit: 0 }; }
        }
        if (loc && loc.area === AREA.M) maxM = Math.max(maxM, loc.offset + len);
        if (la && la.kind === 'const') {
          const h = hwList.find((x) => x.id === la.value);
          if (!h) err(ni, el, `${b.title}: nincs ${la.value} hardverazonosítójú eszköz ehhez a PLC-hez kötve.`, 'LADDR');
          else if (!(rd ? h.iLen : h.qLen)) err(ni, el, `${b.title}: a(z) ${h.devName} eszköznek nincs ${rd ? 'bemeneti' : 'kimeneti'} adata.`, 'LADDR');
          else if (loc && len < (rd ? h.iLen : h.qLen)) err(ni, el, `${b.title}: a RECORD (${len} bájt) rövidebb, mint a(z) ${h.devName} ${rd ? 'bemeneti' : 'kimeneti'} adata (${rd ? h.iLen : h.qLen} bájt).`, 'RECORD');
        }
        st.usesDp = true; st.fw0150 = true;
        emitBox(b.id, 0, 0, 0xFFFF, [la, rv, loc, { kind: 'const', type: T.WORD, value: len }], null, ni, el);
        trace(el);
      }

      // GET / PUT (0.6.0; Studio 0.10.6-tól TIA V20 szerint): a távoli PLC memóriájának olvasása / írása a kapcsolattábla egy
      // kapcsolatán (ID), legfeljebb 4 területpárral (ADDR_i ↔ RD_i / SD_i). Bájtkód: GET2/PUT2 (144/145, fw 0.9.0).
      // Operandusok: ID, ERROR, STATUS, majd területenként: távoli terület (K), DB-szám (K), eltolás (K), hossz (K), helyi kezdőcím
      function compileRemote(ni, el, b) {
        const pins = el.pins || {};
        const isGet = b.key === 'GET';
        const inst = instanceFor(ni, el, el.k, b.inst, el.inst, '');
        const K = (type, value) => ({ kind: 'const', type, value });
        let idOp = null;
        if (!String(pins.ID || '').trim()) err(ni, el, `${b.title}: az ID láb (a kapcsolat azonosítója) nincs bekötve.`, 'ID');
        else {
          idOp = operandFor(ni, el, pins.ID, T.WORD, 'ID');
          if (idOp && idOp.kind === 'const') st.pgIds.add(idOp.value); else if (idOp) st.pgDyn = true;
        }
        const n = varPinCount(el, b);
        const areaOps = [], lens = [];
        let total = 0;
        for (let k = 1; k <= n; k++) {
          const an = 'ADDR_' + k, ln = (isGet ? 'RD_' : 'SD_') + k;
          const rp = parsePtr(pins[an]);
          if (rp.error) err(ni, el, `${b.title}: ${an} (távoli cím): ${rp.error}.`, an);
          const ltxt = String(pins[ln] || '').trim();
          let loc = null, llen = 0, lbit = false;
          if (!ltxt) err(ni, el, `${b.title}: a(z) ${ln} láb (helyi terület) nincs bekötve.`, ln);
          else if (/^P#/i.test(ltxt)) {
            const x = ptrArea(ni, el, b.title, ln, ltxt);
            if (x) { loc = x.loc; llen = x.len; lbit = x.bit; }
          } else if ((() => { const w = parseOperandRaw(ltxt, ctx); return !w.error && w.arr && w.kind === 'mem'; })()) {
            // egész tömb (TIA: Variant a tömbre) – a terület az első elemtől az utolsóig, Bool-tömb nélkül
            const w = parseOperandRaw(ltxt, ctx);
            if (w.type === T.BOOL) err(ni, el, `${b.title}: a(z) ${ln} lábra Bool-tömb nem köthető (bájtos terület kell).`, ln);
            else if (w.area === AREA.L) err(ni, el, `${b.title}: a(z) ${ln} lábra ideiglenes (Temp) tömb nem köthető – a kérés több cikluson át tart.`, ln);
            else { loc = { kind: 'mem', type: T.BYTE, area: w.area, offset: w.offset, bit: 0 }; llen = TYPE_SIZE[w.type] * w.arr.n; }
          } else {
            const o = operandFor(ni, el, ltxt, 0, ln, { writable: isGet });
            if (o && o.kind !== 'mem') err(ni, el, `${b.title}: a(z) ${ln} lábra memóriacím kell (nem állandó).`, ln);
            else if (o && o.dyn) err(ni, el, `${b.title}: a(z) ${ln} lábra változó indexű tömbelem nem köthető.`, ln);
            else if (o && o.area === AREA.L) err(ni, el, `${b.title}: a(z) ${ln} lábra ideiglenes (Temp) változó nem köthető – a kérés több cikluson át tart.`, ln);
            else if (o && o.type === T.BOOL) { llen = 1; lbit = true; loc = o; }   // egy bit (fw 0.9.1)
            else if (o) { llen = TYPE_SIZE[o.type]; loc = Object.assign({}, o, { type: T.BYTE }); }
          }
          if (loc && loc.area === AREA.M) maxM = Math.max(maxM, loc.offset + llen);
          let len = 0;
          if (!rp.error && llen && !!rp.isBit !== lbit) {
            err(ni, el, rp.isBit ? `${b.title}: az ${an} egyetlen bit (BOOL), ezért a(z) ${ln} is egy Bool változó vagy bitcím legyen.`
              : `${b.title}: a(z) ${ln} egyetlen bit (Bool), ezért az ${an} is egy bit legyen (pl. P#M10.3 BOOL 1 vagy %M10.3).`, ln);
          } else if (!rp.error && llen) {
            // TIA V20: GET – a kiolvasott terület (ADDR_i) nem lehet nagyobb a tárolónál (RD_i); PUT – a távoli terület (ADDR_i)
            // legyen legalább akkora, mint a küldött (SD_i). Az átvitt hossz GET-nél az ADDR_i, PUT-nál az SD_i hossza.
            if (isGet && rp.len > llen) err(ni, el, `GET: az ${ln} (${llen} bájt) kisebb, mint a kiolvasandó ${an} terület (${rp.len} bájt).`, ln);
            if (!isGet && llen > rp.len) err(ni, el, `PUT: az ${ln} (${llen} bájt) nagyobb, mint a partner ${an} területe (${rp.len} bájt).`, ln);
            len = Math.min(rp.len, llen);
            if (!isGet && rp.area !== AREA.M && rp.area !== AREA.D) err(ni, el, `PUT: távolról csak M- vagy DB-terület írható (${an}; a bemenetek és kimenetek a partner sajátjai).`, an);
          }
          total += len; lens.push(len);
          if (rp.isBit) st.fw091 = true;
          // bitátvitel: a terület bájtja 0x80 | bit << 4 | terület (a szerver és a VM így ismeri fel)
          areaOps.push(K(T.BYTE, rp.error ? 0 : rp.isBit ? 0x80 | (rp.bit << 4) | rp.area : rp.area), K(T.WORD, rp.error ? 0 : rp.db), K(T.WORD, rp.error ? 0 : rp.off), K(T.WORD, len), loc);
        }
        const umax = pgUserMax(isGet, lens);
        if (total > umax) err(ni, el, `${b.title}: ${n} területpárral egy kérés összesen legfeljebb ${umax} bájt hasznos adatot vihet (most ${total}).`, 'ADDR_1');
        if (lens.some((l) => l > 200)) st.fw091 = true;
        const outs = ['ERROR', 'STATUS'].map((pn) => (String(pins[pn] || '').trim() ? operandFor(ni, el, pins[pn], pn === 'STATUS' ? T.WORD : T.BOOL, pn, { writable: true }) : null));
        st.fw050 = true; st.fw090 = true;
        emitBox(BOX[isGet ? 'GET2' : 'PUT2'].id, 0, 0, inst, [idOp].concat(outs, areaOps), null, ni, el);
        trace(el);
      }

      function operandFor(ni, el, text, want, pinName, opts) {
        opts = opts || {};
        const o = parseOperand(text, ctx);
        if (o.error) { err(ni, el, (pinName ? pinName + ': ' : '') + o.error, pinName); return null; }
        if (opts.writable && o.readOnly) { err(ni, el, `${pinName || 'Operandus'}: a példány ${o.sym} tagja csak olvasható.`, pinName); return null; }
        if (o.fw040) st.fw040 = true;
        if (opts.writable && o.kind === 'const') { err(ni, el, `${pinName || 'Operandus'}: állandóba nem lehet írni.`, pinName); return null; }
        if (opts.writable && sysCfg && o.area === AREA.M && (o.offset === sysCfg.sys || o.offset === sysCfg.clk || (TYPE_SIZE[o.type] > 1 && [sysCfg.sys, sysCfg.clk].some((b) => b !== 0xFFFF && b >= o.offset && b < o.offset + TYPE_SIZE[o.type]))))
          warn(ni, el, `${pinName || 'Operandus'}: a rendszer-/órajel-memória bájtjába írsz (${o.addr}) – a CPU minden ciklusban felülírja.`);
        if (opts.writable && o.area === AREA.I) warn(ni, el, `${pinName || 'Operandus'}: bemeneti területre (${o.addr}) írás – a következő ciklusban felülíródik.`);
        if (opts.writable && o.local && o.section === 'Input' && !isFB) warn(ni, el, `${pinName || 'Operandus'}: Input paraméterbe írás (#${text.replace(/^#/, '')}).`);
        if (want) {
          if (o.absolute && TYPE_SIZE[want] === TYPE_SIZE[o.type]) o.type = want;
          if (!typeCompatible(want, o.type, o.kind === 'const')) {
            err(ni, el, `${pinName || 'Operandus'}: típuseltérés – ${TYPE_NAME[want]} kell, de ${TYPE_NAME[o.type]} (${text}).`, pinName);
            return null;
          }
          if (o.kind === 'const') {
            if (want !== T.STRING && !constFits(want, o.value)) { err(ni, el, `${pinName}: az állandó (${text}) nem fér el ${TYPE_NAME[want]} típusban.`, pinName); return null; }
            // LReal állandó: 8 bájt, a K-operandusba nem fér – a D-terület végi állandótárba kerül (csak olvasható)
            if (want === T.LREAL) return lrealConst(o.exact !== undefined ? o.exact : o.value);
            if (want === T.STRING) return strConst(o.type === T.STRING ? o.bytes : [o.value]);
            o.type = want;
            if (want === T.REAL) o.value = Math.fround(o.value);
          }
        }
        noteUse(o);
        return o;
      }
      // DTL operandus (Studio 0.14.0): a DTL típusú struktúra (vagy DTL#… állandó) címe, a VM 12 bájtot olvas/ír onnan
      function dtlOperand(ni, el, text, pinName, writable) {
        const t = String(text || '').trim();
        if (/^DTL#/i.test(t)) {
          if (writable) { err(ni, el, `${pinName}: állandóba nem lehet írni.`, pinName); return null; }
          const v = parseDtlLiteral(t);
          if (!v) { err(ni, el, `${pinName}: hibás DTL-állandó (${t}) – például DTL#2026-12-19-12:30:00.`, pinName); return null; }
          return { kind: 'mem', type: T.BYTE, area: AREA.D, offset: kAlloc('T' + v.join(','), v, 2), bit: 0, addr: '', kconst: true };
        }
        const o = parseOperand(t, ctx);
        if (o.error) { err(ni, el, `${pinName}: ${o.error}`, pinName); return null; }
        if (!o.st || o.st.key !== 'DTL' || o.kind !== 'mem') { err(ni, el, `${pinName}: típuseltérés – DTL kell, de ${o.st ? o.st.name : TYPE_NAME[o.type] || '?'} (${t}).`, pinName); return null; }
        if (writable && o.readOnly) { err(ni, el, `${pinName}: csak olvasható (${t}).`, pinName); return null; }
        noteUse(o);
        return Object.assign({}, o, { type: T.BYTE, st: undefined });
      }
      // LReal állandó az állandótárban (D-terület, az adatblokkok után; a kezdőértékekkel töltődik be)
      function lrealConst(x) {
        const key = 'L' + (Object.is(x, -0) ? '-0' : String(x));
        e.fw0100 = true;
        return { kind: 'mem', type: T.LREAL, area: AREA.D, offset: kAlloc(key, encodeValue(T.LREAL, x), 8), bit: 0, addr: '', kconst: true };
      }
      // String-állandó az állandótárban: fejléc (legnagyobb = tényleges hossz) + karakterek
      function strConst(bytes) {
        const key = 'S' + bytes.join(',');
        st.fw0110 = true;
        return { kind: 'mem', type: T.STRING, area: AREA.D, offset: kAlloc(key, [bytes.length, bytes.length].concat(bytes), 2), bit: 0, addr: '', kconst: true, sd: { size: (bytes.length + 3) & ~1, str: bytes.length } };
      }
      function kAlloc(key, bytes, align) {
        if (!st.kmap.has(key)) {
          st.ktop = (st.ktop + align - 1) & ~(align - 1);
          st.kmap.set(key, st.kbase + st.ktop);
          st.kpool.push({ off: st.kbase + st.ktop, bytes });
          st.ktop += bytes.length;
        }
        return st.kmap.get(key);
      }
      function trace(el) {
        if (st.traceCount >= maxTrace) return;
        st.traceMap[el.id] = st.traceCount;
        e.u8(OP.TRACE); e.u16(st.traceCount++);
      }
      function edgeMem(ni, el, text) {
        if (!text || !String(text).trim()) {
          // FC-ben nincs példánymemória: az automatikus élbit a hívások között közös
          if (blk.type === 'FC') warn(ni, el, 'FC-ben az automatikus élbit minden hívásnál közös – ha az FC-t több helyről hívod, adj meg saját élbitet (vagy használj FB-t).');
          return allocHiddenBit();
        }
        return operandFor(ni, el, text, T.BOOL, 'Élbit', { writable: true });
      }
      // Bemenet elé kötött logika: a bal oldali sínről (RLO = 1) indul, az eredmény egy rejtett bitbe kerül,
      // a doboz ezt a bitet olvassa. Új opkód nem kell: PUSH1 … COIL rejtett … DROP.
      // A bemenet-logika forrása a fő sor egy pontja is lehet (ps.tap = { s: sor id, i: pont }):
      // ott az áramút-értéket rejtett bitbe mentjük, a bemenet-logika ezzel indul.
      let tapBits = new Map();
      function prepareTaps(ni, root) {
        tapBits = new Map();
        const visit = (series, path) => {
          series.items.forEach((it, idx) => {
            const p2 = path.concat([[series.id, idx]]);
            for (const [pn, ps] of pinSeriesList(it)) {
              if (!ps.tap || !ps.items.length) continue;
              if (ps.tap.s === root.id && ps.tap.i === 0) continue; // a sor eleje = bal sín
              const ok = p2.some(([sid, ix]) => sid === ps.tap.s && ps.tap.i <= ix);
              if (!ok) { err(ni, it, `${pn}: a bemenet forráspontja nem a doboz előtt van (húzd a doboz előtti pontra vagy a bal sínre).`, pn); continue; }
              const key = ps.tap.s + '|' + ps.tap.i;
              if (!tapBits.has(key)) tapBits.set(key, allocHiddenBit());
            }
            if (it.t === 'P') it.branches.forEach((br) => visit(br, p2));
          });
        };
        visit(root, []);
      }
      function pinLogic(ni, el, pinName, depth) {
        const ps = el.pinNets && el.pinNets[pinName];
        if (!ps || ps.t !== 'S' || !ps.items.length) return null;
        let bad = false;
        walk(ps, (x) => { if (isOutput(x)) bad = true; });
        if (bad) err(ni, el, `${pinName}: a bemenet előtti logikában csak érintkező, összehasonlító és ág lehet.`, pinName);
        const hb = allocHiddenBit();
        e.u8(OP.PUSH1);
        const src = ps.tap && tapBits.get(ps.tap.s + '|' + ps.tap.i);
        if (src) { e.u8(OP.CT_NO); e.operand(src); }
        compileSeries(ni, ps, (depth || 0) + 1);
        e.u8(OP.COIL); e.operand(hb);
        e.u8(OP.DROP);
        return Object.assign({}, hb);
      }
      function compileSeries(ni, s, depth) {
        if (depth > 30) { err(ni, null, 'Túl mély elágazás.'); return; }
        // kimenet utáni érintkező / további tekercs a sorban: az S7-1200 is engedi (a tekercs továbbadja az RLO-t) – nincs figyelmeztetés
        for (let i = 0; i < s.items.length; i++) {
          const el = s.items[i];
          const tb = tapBits.get(s.id + '|' + i);
          if (tb) { e.u8(OP.COIL); e.operand(tb); }
          compileEl(ni, el, depth);
        }
      }
      function compileCall(ni, el) {
        const callee = byName.get(String(el.block || '').toLowerCase());
        if (!callee || (callee.type !== 'FC' && callee.type !== 'FB')) {
          err(ni, el, `Nem létező blokk: "${el.block || ''}".`);
          e.u8(OP.PUSH0); e.u8(OP.AND);
          trace(el);
          return;
        }
        if (callee.id === blk.id) err(ni, el, `A(z) ${callee.name} önmagát hívja.`);
        st.calls.push({ from: blk.id, to: callee.id, ni, el });
        const cl = ifl.get(callee.id);
        let instBase = 0xFFFF;
        if (callee.type === 'FB') {
          const nm = String(el.inst || '').trim().replace(/^"(.*)"$/, '$1');
          const info = nm[0] !== '#' && symCtx.dbs && symCtx.dbs.get(nm.toLowerCase());
          if (nm[0] === '#') {
            // multipéldány (TIA: Multi instance): az FB Static változója, FB típussal – a hívó példány-DB-jén belül
            const o = isFB ? parseOperand(nm, ctx) : null;
            if (!isFB) err(ni, el, `${callee.name}: multipéldány (#${nm.slice(1)}) csak FB-ben hívható – itt példány-DB kell.`);
            else if (!o || o.error || o.kind !== 'mem' || o.area !== AREA.DI || !o.st || !o.st.inst || o.st.inst.kind !== 'fb' || o.dyn) err(ni, el, `${callee.name}: a(z) "${nm}" nem FB típusú Static változó.`);
            else if (o.st.inst.fb.toLowerCase() !== callee.name.toLowerCase()) err(ni, el, `"${nm}" típusa "${o.st.inst.fb}", nem a(z) ${callee.name}.`);
            else { instBase = 0x8000 | o.offset; st.fw0140 = true; }
          }
          else if (!nm) err(ni, el, `${callee.name}: hiányzik a példány-DB.`);
          else if (!info) err(ni, el, `${callee.name}: nem létező példány-DB: "${nm}".`);
          else if (String(info.block.instanceOf || '').toLowerCase() !== callee.name.toLowerCase()) err(ni, el, `"${nm}" nem a(z) ${callee.name} példány-DB-je.`);
          else { instBase = info.base; st.instList.push({ db: info.name, ni, el, block: bname }); }
        }
        const pins = el.pins || {};
        const binds = [];
        for (const p of cl.params) {
          if (p.dir === 1 && p.type === T.BOOL) {
            const pl = pinLogic(ni, el, p.name, 1);
            if (pl) { binds.push({ dir: p.dir, p: { kind: 'mem', area: p.area, offset: p.offset, bit: p.bit, type: p.type }, a: pl }); continue; }
          }
          const txt = pins[p.name];
          if (txt === undefined || String(txt).trim() === '') {
            const hwIn = ((callee.iface && callee.iface.Input) || []).some((v) => v && v.name === p.name && v.type === 'HW_IO');
            if (hwIn && callee.type === 'FB') warn(ni, el, `${callee.name}: a(z) ${p.name} (hardverazonosító) nincs bekötve – válaszd ki az eszköz rendszerállandóját, pl. "${hwList.length ? hwList[0].name : 'Eszköz_1~IO'}".`);
            if ((callee.type === 'FC' && p.dir !== 2) || p.dir === 3) err(ni, el, `${callee.name}: a(z) ${p.name} paraméter nincs bekötve.`, p.name);
            continue;
          }
          const a = operandFor(ni, el, txt, p.type, p.name, { writable: !!(p.dir & 2) });
          if (a && a.hw && callee.lib && callee.lib.tdd && a.hw.tdd !== callee.lib.tdd) warn(ni, el, `${callee.name}: a blokk a(z) ${(BUILTIN_TDD.find((x) => x.id === callee.lib.tdd) || { model: callee.lib.tdd }).model} eszközhöz készült, a(z) ${a.hw.devName} viszont ${a.hw.model}.`);
          binds.push({ dir: p.dir, p: { kind: 'mem', area: p.area, offset: p.offset, bit: p.bit, type: p.type }, a });
        }
        prepIdx(ni, el, binds.map((b) => b.a));
        e.u8(OP.CALL); e.u8(Math.max(0, codeBlocks.indexOf(callee))); e.u16(instBase); e.u8(binds.length);
        for (const b of binds) { e.u8(b.dir); e.operand(b.p); e.operand(b.a); }
        trace(el);
      }
      function compileEl(ni, el, depth) {
        if (el.t === 'P') {
          if (el.branches.length < 2) { err(ni, el, 'Hibás párhuzamos ág.'); }
          // nyitott leágazás: az eredménye nem csatlakozik vissza (DUP … DROP), csak a saját kimenetei hatnak
          let closedN = 0;
          el.branches.forEach((br) => {
            if (br.open) {
              if (!br.items.length) err(ni, el, 'Üres leágazás – tegyél rá elemet, vagy töröld (jobb klikk a végén).');
              else {
                let out = false; walk(br, (x) => { if (isOutput(x)) out = true; });
                if (!out) err(ni, br.items[br.items.length - 1], 'A leágazás vége nincs bekötve – húzd a végét egy áramútba vagy doboz-bemenetre, vagy zárd tekerccsel.');
              }
              e.u8(OP.DUP);
              compileSeries(ni, br, depth + 1);
              e.u8(OP.DROP);
              return;
            }
            if (!br.items.length) err(ni, el, 'Üres párhuzamos ág.');
            e.u8(OP.DUP);
            compileSeries(ni, br, depth + 1);
            e.u8(closedN === 0 ? OP.SWAP : OP.ORU);
            closedN++;
          });
          if (!closedN) { err(ni, el, 'Hibás párhuzamos ág.'); e.u8(OP.DUP); }
          e.u8(OP.DROP);
          return;
        }
        if (el.t === 'C') {
          if (el.k === 'NOT') { e.u8(OP.NOT); trace(el); return; }
          const o = operandFor(ni, el, el.op, T.BOOL, 'Operandus');
          if (el.k === 'NO' || el.k === 'NC') {
            prepIdx(ni, el, [o]);
            e.u8(el.k === 'NO' ? OP.CT_NO : OP.CT_NC); e.operand(o);
          } else if (el.k === 'P' || el.k === 'N') {
            const m = edgeMem(ni, el, el.mem);
            prepIdx(ni, el, [o, m]);
            e.u8(el.k === 'P' ? OP.CT_P : OP.CT_N); e.operand(o); e.operand(m);
          } else err(ni, el, 'Ismeretlen érintkező.');
          trace(el);
          return;
        }
        if (el.t === 'O') {
          const def = COILS[el.k];
          if (!def) { err(ni, el, 'Ismeretlen tekercs.'); return; }
          if (el.k === 'RET') { e.u8(OP.RET); trace(el); return; }
          if (def.timer) {
            // időzítő-tekercs: az RLO az időzítő IN-je, a doboz Q-ja eldobódik, az RLO továbbmegy
            const inst = instanceFor(ni, el, el.k, BOX[el.k].inst, el.inst);
            const ptOn = lastInstPt;
            const pt = String(el.pt || '').trim() ? operandFor(ni, el, el.pt, T.TIME, 'PT') : (err(ni, el, `-(${el.k})-: hiányzik az idő (PT).`, 'pt'), null);
            e.u8(OP.DUP);
            emitBox(BOX[el.k].id, 0, ptOn ? 1 : 0, inst, el.k === 'TONR' ? [null, pt, null] : [pt, null], null, ni, el);
            e.u8(OP.DROP);
            trace(el);
            return;
          }
          if (def.timerRef) {
            const name = String(el.inst || '').trim();
            const tt = `-(${el.k})-`;
            // látható példány (példány-DB, #Static, "DB".tag): IEC_TIMER kell; -(PT)- csak ilyenre (a régi, rejtett példányban nincs PT)
            const vis = name ? visibleInstance(ni, Object.assign({}, el, { k: 'TON' }), name, '', tt) : null;
            const ex = !vis && name && findInstance(name);
            if (!name) err(ni, el, `${tt}: add meg az időzítő példányát.`, 'inst');
            else if (!vis && !ex) err(ni, el, `${tt}: nincs ilyen időzítő-példány: "${name}".`, 'inst');
            else if (ex && TIMER_KINDS.indexOf(ex.kind) < 0) err(ni, el, `${tt}: a(z) "${name}" nem időzítő (${ex.kind}).`, 'inst');
            const code = vis ? vis.code : ex ? ex.code : 0xFFFF;
            if (el.k === 'PT') {
              // -(PT)- (időtartam betöltése): RLO = 1 → a PT a példány PT tagjába (MOVE a példány [16] helyére)
              if (ex) err(ni, el, `-(PT)-: a(z) "${name}" régi, rejtett példány – nincs PT tagja. Hozd létre példány-DB-ként (vagy multipéldányként) a hívási beállításokban.`, 'inst');
              const pt = String(el.pt || '').trim() ? operandFor(ni, el, el.pt, T.TIME, 'PT') : (err(ni, el, '-(PT)-: hiányzik az időtartam (PT).', 'pt'), null);
              const dst = vis && vis.code !== 0xFFFF ? { kind: 'mem', type: T.TIME, area: code & 0x8000 ? AREA.DI : AREA.D, offset: (code & 0x8000 ? code & 0x7FFF : code & 0x3FFF) + 16, bit: 0 } : null;
              e.u8(OP.DUP);
              emitBox(BOX.MOVE.id, T.TIME, 0, 0xFFFF, [pt, dst], null, ni, el);
              e.u8(OP.DROP);
              trace(el);
              return;
            }
            e.u8(OP.DUP);
            emitBox(BOX.RT.id, 0, 0, code, []);
            e.u8(OP.DROP);
            trace(el);
            return;
          }
          if (def.label) {
            const L = String(el.op || '').trim().toUpperCase();
            if (!labels.has(L)) err(ni, el, `Nem létező ugrási címke: "${el.op || ''}".`);
            e.u8(el.k === 'JMP' ? OP.JMP : OP.JMPN);
            jumpPatches.push({ at: e.pos, label: L });
            e.u16(0);
            trace(el);
            return;
          }
          const o = operandFor(ni, el, el.op, T.BOOL, 'Operandus', { writable: true });
          if (def.count) {
            if (o && o.kind === 'mem' && o.type !== T.BOOL) err(ni, el, 'Bitcím kell.');
            const n = parseInt(el.n, 10);
            if (!(n >= 1 && n <= 1024)) err(ni, el, 'A bitek száma (N) 1..1024 lehet.');
            prepIdx(ni, el, [o]);
            e.u8(el.k === 'SET_BF' ? OP.SET_BF : OP.RESET_BF); e.operand(o); e.u16(n || 1);
            trace(el);
            return;
          }
          const map = { '=': OP.COIL, '/': OP.COILN, S: OP.SET, R: OP.RST, P: OP.PCOIL, N: OP.NCOIL };
          const m = def.mem ? edgeMem(ni, el, el.mem) : null;
          prepIdx(ni, el, [o, m]);
          e.u8(map[el.k]); e.operand(o);
          if (def.mem) e.operand(m);
          trace(el);
          return;
        }
        if (el.t === 'B' && el.k === 'CALL') { compileCall(ni, el); return; }
        if (el.t === 'B') {
          const b = boxDefOf(el);
          if (!b || b.internal) { err(ni, el, `Ismeretlen utasítás: ${el.k}`); return; }
          const pins = el.pins || {};
          let dtName = el.dt || b.dt || '';
          if (b.dtypes && b.dtypes.indexOf(dtName) < 0) { err(ni, el, `${b.title}: érvénytelen adattípus (${dtName || '???'}).`); dtName = b.dtypes[0]; }
          let dt2Name = el.dt2 || b.dt2 || '';
          if (b.dt2types && b.dt2types.indexOf(dt2Name) < 0) { err(ni, el, `${b.title}: érvénytelen céltípus (${dt2Name || '???'}).`); dt2Name = b.dt2types[0]; }
          const dt = dtName === 'DTL' ? DTL_T : TYPE_BY_NAME[dtName] || 0;
          const dt2 = dt2Name === 'DTL' ? DTL_T : TYPE_BY_NAME[dt2Name] || 0;
          if (b.str || dt === T.STRING) st.fw0110 = true;
          if (b.tm || dt === DTL_T) st.fw0120 = true;
          if (b.clock) st.usesClock = true;
          if (b.irq) { st.usesIrq = true; st.fw0130 = true; }
          if (el.k === 'T_CONV' && !tConvOk(dt, dt2)) err(ni, el, `T_CONV: ${dtName} → ${dt2Name} átalakítás nincs (Time ↔ egész, Date/TOD ↔ egész, DTL → Date / TOD, Date → DTL).`);
          if (el.k === 'S_CONV' && dt !== T.STRING && dt2 !== T.STRING) err(ni, el, 'S_CONV: az egyik oldal String legyen (számot / karaktert szöveggé vagy szöveget számmá alakít).');
          if (b.jump) { compileJump(ni, el, b, dt); return; }
          if (b.remote) { compileRemote(ni, el, b); return; }
          if (b.dp) { compileDp(ni, el, b); return; }
          if (el.k === 'MOVE' && compileStructMove(ni, el, pins)) return;
          const inst = b.inst ? instanceFor(ni, el, el.k, b.inst, el.inst, dtName) : 0xFFFF;
          const ops = [];
          for (const pin of boxOperandPins(b)) {
            const want = pin.t === 'dt' ? dt : pin.t === 'dt2' ? dt2 : TYPE_BY_NAME[pin.t];
            const pl = pinLogic(ni, el, pin.n, depth);
            if (pl) { ops.push(pl); continue; }
            const txt = pins[pin.n];
            const isOut = b.out.indexOf(pin) >= 0 || pin === b.top;
            if (txt === undefined || String(txt).trim() === '') {
              if (pin.n === 'M_BIT') { ops.push(allocHiddenBit()); continue; }
              if (pin.opt || (b.in.indexOf(pin) >= 0 && want === T.BOOL && pin !== b.top) || (el.k === 'CALCULATE' && pin.n !== 'OUT')) { ops.push(null); continue; }
              err(ni, el, `${b.title}: a(z) ${pin.n} láb nincs bekötve.`, pin.n);
              ops.push(null);
              continue;
            }
            if (b.irq && pin.n === 'OB_NR') {
              // TIA: az OB neve (rendszerállandó) is megadható – a fordító az OB számára cseréli
              const nm = String(txt).trim().replace(/^"(.*)"$/, '$1').toLowerCase();
              const ob = project.blocks.find((x) => x.type === 'OB' && x.name.toLowerCase() === nm);
              if (ob) { ops.push({ kind: 'const', type: T.INT, value: ob.number }); continue; }
            }
            const isDtl = pin.t === 'DTL' || (pin.t === 'dt' && dt === DTL_T) || (pin.t === 'dt2' && dt2 === DTL_T);
            if (isDtl) { ops.push(dtlOperand(ni, el, txt, pin.n, isOut || pin.inout)); continue; }
            ops.push(operandFor(ni, el, txt, want, pin.n, { writable: isOut || pin.inout }));
          }
          if (b.blk) {
            // MOVE_BLK / FILL_BLK: tömb helyett a megadott címtől folytonos terület (COUNT elem)
            const chk = (o, pn) => { if (o && o.kind !== 'mem') err(ni, el, `${b.title}: a(z) ${pn} lábra memóriacím kell (nem állandó).`, pn); };
            if (b.key === 'MOVE_BLK' || b.key === 'UMOVE_BLK') chk(ops[0], 'IN');
            chk(ops[2], 'OUT');
            // tömbelem (TIA: IN/OUT = tömb eleme): a másolás nem lóghat ki a tömbből – állandó indexnél és COUNT-nál
            // fordításkor ellenőrizzük, különben a VM (OP_IDX → hátralévő elemek száma; túllépéskor nem másol, ENO = 0)
            const cnt = ops[1] && ops[1].kind === 'const' ? ops[1].value : null;
            [[ops[0], 'IN'], [ops[2], 'OUT']].forEach(([o, pn]) => {
              if (!o || !o.elemOf || (pn === 'IN' && !(b.key === 'MOVE_BLK' || b.key === 'UMOVE_BLK'))) return;
              if (o.elemOf.type !== dt) err(ni, el, `${b.title}: a(z) ${pn} tömb elemtípusa (${TYPE_NAME[o.elemOf.type]}) eltér a doboz típusától (${dtName}).`, pn);
              if (!o.dyn && cnt !== null) {
                const left = o.elemOf.arr.hi - o.index + 1;
                if (cnt > left) err(ni, el, `${b.title}: COUNT (${cnt}) több, mint a(z) ${pn} tömb hátralévő elemei (${o.sym}-tól ${left} elem).`, 'COUNT');
              } else o.forceIdx = true;
            });
          }
          let tail = null;
          if (el.k === 'CALCULATE') {
            // operandusok: OUT, IN1..INn, majd a képlet állandói; utána az RPN
            const n = b.in.length;
            const pc = parseCalc(el.expr, n, dt === T.REAL);
            const outOp = ops[n];
            const list = [outOp].concat(ops.slice(0, n));
            tail = [];
            if (pc.error) err(ni, el, `CALCULATE: ${pc.error}`, 'expr');
            else {
              const used = new Set();
              for (const x of pc.rpn) {
                if (x.in) { used.add(x.in); tail.push(x.in); }
                else if (x.num !== undefined) {
                  if (dt !== T.REAL && !constFits(dt, x.num)) err(ni, el, `CALCULATE: az állandó (${x.num}) nem fér el ${TYPE_NAME[dt]} típusban.`, 'expr');
                  list.push({ kind: 'const', type: dt, value: dt === T.REAL ? Math.fround(x.num) : x.num });
                  tail.push(list.length - 1);
                } else tail.push(x.op);
              }
              for (let i = 1; i <= n; i++) if (used.has(i) && !list[i]) err(ni, el, `CALCULATE: az IN${i} a képletben szerepel, de nincs bekötve.`, 'IN' + i);
              if (list.length > 32) err(ni, el, 'CALCULATE: túl sok állandó a képletben (bemenetekkel együtt legfeljebb 31).', 'expr');
            }
            ops.length = 0; ops.push(...list);
          }
          // fw 0.5.1: ADD/MUL/MIN/MAX/AND/OR/XOR kettőnél több bemenettel, MOVE több kimenettel
          if (FW051_EXPAND.has(b.key) && b.n > BOX[b.key].varPins.def) st.fw051 = true;
          // időzítő látható példánnyal (fw 0.14.0): dt2 bit0 = a VM a PT-t a példány [16] helyére is írja (TIA: IEC_TIMER.PT)
          emitBox(b.id, dt, TIMER_KINDS.indexOf(el.k) >= 0 && b.inst && lastInstPt ? 1 : dt2, inst, ops, tail, ni, el);
          trace(el);
          return;
        }
        err(ni, el, 'Ismeretlen elem.');
      }

      const entry = e.pos;
      // rendszer- és órajel-memória (TIA: CPU tulajdonságai → System and clock memory)
      if (blk.type === 'OB' && (blk.number === 1 || blk.number === 100) && sysCfg) { e.u8(OP.SYSB); e.u16(sysCfg.sys); e.u16(sysCfg.clk); }
      // Modbus-adatpontok skálázása (hálózati nézet): az OB1 elején, a felhasználói hálózatok előtt – valós érték = nyers × szorzó + eltolás
      if (blk.type === 'OB' && blk.number === 1) for (const fs of fieldScale) {
        const ferr = []; const fe = (msg) => ferr.push(msg);
        const opnd = (txt, want) => { const o = parseOperand(txt, ctx); if (o.error) { fe(o.error); return null; }
          if (o.absolute && TYPE_SIZE[want] === TYPE_SIZE[o.type]) o.type = want;
          if (o.kind === 'const') { o.type = want; if (want === T.REAL) o.value = Math.fround(o.value); }
          noteUse(o); return o; };
        const rawT = TYPE_BY_NAME[fs.type] || T.INT;
        const raw = opnd(fs.raw, rawT), out = opnd(fs.out, T.REAL), k = opnd(realConst(fs.mul), T.REAL), c = fs.off ? opnd(realConst(fs.off), T.REAL) : null;
        if (ferr.length || !raw || !out || !k) { errs.push({ where: 'modbus', index: -1, block: 'Hálózat', device: fs.dev, msg: `${fs.devName} – ${fs.label}: a skálázás nem fordítható (${ferr.join('; ')}).` }); continue; }
        const box = (key, dt, dt2, ops) => { e.u8(OP.BOX); e.u8(BOX[key].id); e.u8(dt); e.u8(dt2); e.u16(0xFFFF); e.u8(ops.length); ops.forEach((o) => e.operand(o)); };
        e.u8(OP.CLR); e.u8(OP.PUSH1);
        if (rawT === T.REAL) box('MUL', T.REAL, 0, [raw, k, out]);
        else { box('CONV', rawT, T.REAL, [raw, out]); box('MUL', T.REAL, 0, [out, k, out]); }
        if (c) box('ADD', T.REAL, 0, [out, c, out]);
      }
      nets.forEach((net, ni) => {
        e.u8(OP.CLR);
        if (net.label && labels.has(net.label.trim().toUpperCase())) labels.set(net.label.trim().toUpperCase(), e.pos - 1);
        const root = net.root;
        if (!root || !root.items.length) { warn(ni, null, 'Üres hálózat.'); return; }
        let hasOut = false;
        walk(root, (el) => { if (isOutput(el)) hasOut = true; });
        if (!hasOut) err(ni, null, 'A hálózat nincs lezárva (hiányzik a tekercs vagy doboz).');
        prepareTaps(ni, root);
        e.u8(OP.PUSH1);
        compileSeries(ni, root, 0);
      });
      e.u8(OP.END);
      jumpPatches.forEach((pp) => { const t = labels.get(pp.label); if (t !== undefined && t >= 0) e.patch16(pp.at, t); });
      return { entry, frame: lay.frame, instSize: isFB ? ((fb.top + 1) & ~1) : 0, fbInstances: isFB ? Array.from(fb.instances.values()) : [], insts: isFB ? fb.instances : null };
    }

    // 1. menet: az FB-k rejtett példánymemóriájának mérete (időzítők, élbitek) – a multipéldányok miatt függőségi sorrendben
    // (a belső FB előbb), az FB-típusú Static mérete így a belső FB teljes példánymérete
    const fbSize = new Map();
    const fbDeps = (b) => {
      const out = [];
      for (const v of (b.iface && b.iface.Static) || []) {
        const m = v && UDT_RE.exec(String(v.type || ''));
        const arrM = v && ARRAY_RE.exec(String(v.type || ''));
        const inner = m ? m[1] : arrM && UDT_RE.test(arrM[3]) ? UDT_RE.exec(arrM[3])[1] : null;
        if (inner && curFbs.has(inner.trim().toLowerCase()) && !curTypes.has(inner.trim().toLowerCase())) out.push(curFbs.get(inner.trim().toLowerCase()));
      }
      return out;
    };
    const fbOrder = [], fbState = new Map();
    const visitFb = (b, path) => {
      const k = fbState.get(b.id);
      if (k === 2) return;
      if (k === 1) { errors.push({ block: b.name, blockId: b.id, where: 'iface', msg: `${b.name}: körkörös multipéldány (${path.concat(b.name).join(' → ')}) – egy FB nem tartalmazhatja önmagát.` }); return; }
      fbState.set(b.id, 1);
      for (const d of fbDeps(b)) visitFb(d, path.concat(b.name));
      fbState.set(b.id, 2); fbOrder.push(b);
    };
    for (const b of codeBlocks) if (b.type === 'FB') visitFb(b, []);
    const preDbs = new Map();
    for (const d of dbBlocks) if (sysDbNames.has(String(d.name).toLowerCase())) preDbs.set(String(d.name).toLowerCase(), { name: d.name, base: 0, sysInst: sysInstSt(d.instanceOf), vars: new Map(), block: d });
    for (const b of fbOrder) {
      stCache.clear();
      ifl.set(b.id, layoutIface(b, []));
      const r = compileBlock(b, newShared(), { map: sym.map, hw: hwMap, dbs: preDbs, dbByNum: new Map() }, [], []);
      fbSize.set(b.name.toLowerCase(), r.instSize);
      fbInstSizes.set(b.name.toLowerCase(), r.instSize);
    }
    stCache.clear();
    for (const b of codeBlocks) ifl.set(b.id, layoutIface(b, errors));

    // --- Adatblokkok elhelyezése a D területen ---
    const dbs = new Map(), dbByNum = new Map();
    let dTop = 0;
    const dInitList = [];
    for (const db of dbBlocks) {
      let vars = [], size = 0;
      const sysSt = db.instanceOf && SYS_INST_RE.test(String(db.instanceOf)) ? sysInstSt(db.instanceOf) : null;
      if (sysSt) {
        // időzítő / számláló / él példány-DB-je (TIA: IEC_Timer_0_DB, „Programerőforrások”) – a tagok a rendszertípuséi
        for (const m of sysSt.members) vars.push({ name: m.name, type: m.type, rel: m.off, bit: m.bit, def: '' });
        size = sysSt.size;
      } else if (db.instanceOf) {
        const fbb = byName.get(String(db.instanceOf).toLowerCase());
        if (!fbb || fbb.type !== 'FB') { errors.push({ block: db.name, blockId: db.id, msg: `${db.name}: a(z) "${db.instanceOf}" FB nem létezik.` }); continue; }
        const lay = ifl.get(fbb.id);
        for (const v of lay.locals.values()) if (v.area === AREA.DI) vars.push({ name: v.name, type: v.type, rel: v.offset, bit: v.bit, def: v.def, section: v.section, arr: v.arr, st: v.st, sd: v.sd, member: v.member });
        size = Math.max(lay.instSize, fbSize.get(fbb.name.toLowerCase()) || 0);
      } else {
        const list = (db.vars || []).filter((v) => v && String(v.name || '').trim());
        const seen = new Set();
        list.forEach((v) => {
          const nm = String(v.name).trim();
          if (!/^[A-Za-z_áéíóöőúüűÁÉÍÓÖŐÚÜŰ][\wáéíóöőúüűÁÉÍÓÖŐÚÜŰ]*$/.test(nm)) errors.push({ block: db.name, blockId: db.id, where: 'db', msg: `${db.name}: érvénytelen változónév: "${nm}".` });
          if (seen.has(nm.toLowerCase())) errors.push({ block: db.name, blockId: db.id, where: 'db', msg: `${db.name}: a(z) "${nm}" többször szerepel.` });
          seen.add(nm.toLowerCase());
          const vpt = parseVarType(v.type, v.members);
          if (!vpt) errors.push({ block: db.name, blockId: db.id, where: 'db', msg: `${db.name}.${nm}: ismeretlen adattípus (${v.type}).` });
          else if (vpt.st && vpt.st.inst && (vpt.st.inst.kind === 'fb' || vpt.arr)) errors.push({ block: db.name, blockId: db.id, where: 'db', msg: `${db.name}.${nm}: ${vpt.arr ? 'példányokból álló tömb még nem használható' : 'FB-példány (multipéldány) csak FB Static részében lehet'}.` });
        });
        const lay = layoutVars(list, 0);
        list.forEach((v, i) => {
          const en = lay.entries[i];
          if (!en) return;
          const nm = String(v.name).trim();
          vars.push({ name: nm, type: en.type, rel: en.off, bit: en.bit, def: v.start, arr: en.arr, st: en.st, sd: en.sd });
          if (en.st && !en.arr) flatStruct(nm, '', en.off, 0, en.st, v.starts, (m) => vars.push(m));
        });
        size = lay.size;
      }
      dTop = (dTop + 3) & ~3;
      const base = dTop;
      dTop += Math.max(size, 2);
      const info = { name: db.name, num: db.number, base, size: Math.max(size, 2), block: db, vars: new Map(), retain: !!db.retain, sysInst: sysSt, optimized: !db.instanceOf && !!db.optimized, layoutSig: vars.map((v) => v.name + ':' + v.type + (v.arr ? `[${v.arr.lo}..${v.arr.hi}]` : '') + '@' + v.rel + '.' + (v.bit || 0)).join(',') };
      for (const v of vars) { v.abs = base + v.rel; info.vars.set(v.name.toLowerCase(), v); }
      dbs.set(db.name.toLowerCase(), info);
      dbByNum.set(db.number, info);
      dInitList.push(info);
    }
    if (dTop > AREA_SIZE[AREA.D]) errors.push({ msg: `Elfogyott az adatblokk-memória (${dTop} / ${AREA_SIZE[AREA.D]} bájt).` });
    let dInit = new Uint8Array(Math.min(dTop, AREA_SIZE[AREA.D]));
    for (const info of dInitList) {
      for (const v of info.vars.values()) {
        if (v.sd) {
          const n = v.arr ? v.arr.n : 1;
          const parts = v.arr ? splitArrayValues(v.def, T.STRING) : [String(v.def == null ? '' : v.def).trim()];
          if (parts.length > n) errors.push({ block: info.name, blockId: info.block.id, where: 'db', msg: `${info.name}.${v.name}: több kezdőérték, mint ahány eleme van a tömbnek (${n}).` });
          for (let k = 0; k < n; k++) {
            const e2 = initString(dInit, v.abs + k * v.sd.size, v.sd.str, parts[k] || '');
            if (e2) { errors.push({ block: info.name, blockId: info.block.id, where: 'db', msg: `${info.name}.${v.name}${v.arr ? '[' + (v.arr.lo + k) + ']' : ''}: ${e2}.` }); break; }
          }
          continue;
        }
        if (v.st) {
          // struktúratömb: minden elem a típus alapértékeit kapja (a lapított tagok a saját kezdőértéküket lent)
          if (v.arr) {
            const errs = [];
            for (let k = 0; k < v.arr.n; k++) initStructInto(dInit, v.abs + k * v.st.size, v.st, errs);
            if (errs.length) errors.push({ block: info.name, blockId: info.block.id, where: 'db', msg: `${info.name}.${v.name}: ${errs[0]}.` });
          }
          continue;
        }
        const txt = v.def === undefined || v.def === null ? '' : String(v.def).trim();
        if (!txt) continue;
        if (v.arr) {
          // tömb kezdőértékei sorban, pontosvesszővel (nem Real elemeknél vesszővel is) elválasztva; a hiányzók 0-k
          const parts = splitArrayValues(txt, v.type);
          if (parts.length > v.arr.n) { errors.push({ block: info.name, blockId: info.block.id, where: 'db', msg: `${info.name}.${v.name}: több kezdőérték, mint ahány eleme van a tömbnek (${v.arr.n}).` }); continue; }
          parts.forEach((pt, k) => {
            if (!pt) return;
            const val = parseValueFor(pt, v.type);
            if (val === null) { errors.push({ block: info.name, blockId: info.block.id, where: 'db', msg: `${info.name}.${v.name}[${v.arr.lo + k}]: érvénytelen kezdőérték (${pt}).` }); return; }
            const a = arrayElemAddr(v.abs, 0, v.type, v.arr, v.arr.lo + k);
            if (a.off >= dInit.length) return;
            if (v.type === T.BOOL) { if (val) dInit[a.off] |= 1 << a.bit; }
            else encodeValue(v.type, val).forEach((bt, q) => { if (a.off + q < dInit.length) dInit[a.off + q] = bt; });
          });
          continue;
        }
        const val = parseValueFor(txt, v.type);
        if (val === null) { errors.push({ block: info.name, blockId: info.block.id, where: 'db', msg: `${info.name}.${v.name}: érvénytelen kezdőérték (${txt}).` }); continue; }
        if (v.abs >= dInit.length) continue;
        if (v.type === T.BOOL) { if (val) dInit[v.abs] |= 1 << v.bit; }
        else encodeValue(v.type, val).forEach((bt, i) => { if (v.abs + i < dInit.length) dInit[v.abs + i] = bt; });
      }
    }

    // 2. menet: minden kódblokk lefordítása
    const st = newShared();
    st.kbase = (dTop + 7) & ~7;
    const symCtx = { map: sym.map, hw: hwMap, dbs, dbByNum, insts: st.instances, gInsts: st.instances };
    const table = [];
    const fbInstances = [];
    const blockInsts = new Map();
    codeBlocks.forEach((b) => { if (b.type !== 'FB') preallocInstances(b, st, null); });
    codeBlocks.forEach((b) => {
      const r = compileBlock(b, st, symCtx, errors, warnings);
      table.push({ entry: r.entry, frame: r.frame, flags: b.type === 'FB' ? 1 : 0, block: b });
      fbInstances.push(...r.fbInstances);
      if (r.insts) blockInsts.set(b.id, r.insts);
    });
    const e = st.e;
    // LReal állandótár a D-terület végén (a DB-k után) – a kezdőértékek részeként töltődik be
    if (st.kpool.length) {
      const top = st.kbase + st.ktop;
      if (top > AREA_SIZE[AREA.D]) errors.push({ msg: `Elfogyott az adatblokk-memória az LReal- és szövegállandók miatt (${top} / ${AREA_SIZE[AREA.D]} bájt).` });
      const nd = new Uint8Array(Math.min(top, AREA_SIZE[AREA.D]));
      nd.set(dInit);
      st.kpool.forEach((k) => k.bytes.forEach((bt, q) => { const at = k.off + q; if (at < nd.length) nd[at] = bt; }));
      dInit = nd;
    }
    // rekurzió és hívatlan blokkok
    const graph = new Map();
    for (const c of st.calls) { if (!graph.has(c.from)) graph.set(c.from, new Set()); graph.get(c.from).add(c.to); }
    const state = new Map();
    const cyc = (id) => {
      state.set(id, 1);
      for (const n of graph.get(id) || []) { if (state.get(n) === 1) return true; if (!state.has(n) && cyc(n)) return true; }
      state.set(id, 2);
      return false;
    };
    for (const b of codeBlocks) if (!state.has(b.id) && cyc(b.id)) { errors.push({ block: b.name, blockId: b.id, msg: `Rekurzív blokkhívás (${b.name}) – a blokkok nem hívhatják egymást körbe.` }); break; }
    const called = new Set(st.calls.map((c) => c.to));
    for (const b of codeBlocks) if ((b.type === 'FC' || b.type === 'FB') && !called.has(b.id)) warnings.push({ block: b.name, blockId: b.id, msg: `A(z) ${b.name} [${b.type}${b.number}] sehol nincs meghívva.` });
    const instUse = new Map();
    for (const u of st.instList) { const k = u.db.toLowerCase(); if (instUse.has(k)) warnings.push({ block: u.block, network: u.ni, elem: u.el.id, msg: `A(z) "${u.db}" példány-DB-t több hívás is használja – közös állapot.` }); instUse.set(k, 1); }
    // legnagyobb lokális veremigény (hívási lánc mentén)
    const memo = new Map();
    const need = (id, depth) => {
      if (depth > MAX_CALL_DEPTH) return 0;
      if (memo.has(id)) return memo.get(id);
      const t = table.find((x) => x.block.id === id);
      let m = 0;
      for (const n of graph.get(id) || []) m = Math.max(m, need(n, depth + 1));
      const r = (t ? t.frame : 0) + m;
      memo.set(id, r);
      return r;
    };
    let lMax = 0;
    if (!errors.some((x) => /Rekurzív/.test(x.msg))) {
      // a megszakítás-OB a főciklus (vagy az indítás) bármely pontján fut, a keretei azok fölé kerülnek (egymást nem szakítják meg)
      let lMain = 0, lIrq = 0;
      for (const b of codeBlocks) if (b.type === 'OB') { const k = obKindOf(b), n = need(b.id, 0); if (OB_KINDS[k] && OB_KINDS[k].code) lIrq = Math.max(lIrq, n); else lMain = Math.max(lMain, n); }
      lMax = lMain + lIrq;
    }
    if (lMax > AREA_SIZE[AREA.L]) errors.push({ msg: `Túl sok lokális (Temp) változó a hívási láncban (${lMax} bájt, max. ${AREA_SIZE[AREA.L]}).` });
    if (st.xTop > AREA_SIZE[AREA.X]) errors.push({ msg: 'Elfogyott a példánymemória (túl sok időzítő/számláló).' });
    if (codeBlocks.length > 250) errors.push({ msg: 'Túl sok programblokk (max. 250).' });

    // --- Programkép (v2) ---
    const nameBytes = new TextEncoder().encode(String(project.name || 'Projekt').slice(0, 15));
    const header = 48;
    const imgPins = prof.virtual ? [] : pinEntries, pinBytes = imgPins.length * 5;
    const tblBytes = table.length * 6;
    // --- Remanens adatok (TIA: „Retain”): M-bájtok MB0-tól + a megjelölt DB-k → függelék a kód után ---
    const retainRanges = [];
    const retainM = Math.max(0, Math.min(AREA_SIZE[AREA.M], dev.retainM | 0));
    if (retainM) retainRanges.push({ area: AREA.M, off: 0, len: retainM, what: 'M' });
    for (const info of dInitList) if (info.retain) retainRanges.push({ area: AREA.D, off: info.base, len: info.size, what: info.name + '#' + info.layoutSig });
    let retainTotal = 0;
    for (const r of retainRanges) retainTotal += r.len;
    if (retainTotal > 4096) errors.push({ msg: `Túl sok remanens adat (${retainTotal} bájt, max. 4096).`, where: 'device', block: 'Eszközkonfiguráció' });
    if (retainRanges.length > 64) errors.push({ msg: 'Túl sok remanens adatblokk (max. 63).' });
    const pfPin = (dev.pins || []).some((p) => p.kind === 'PFAIL');
    let trailer = new Uint8Array(0), retainSig = 0;
    if (retainRanges.length) {
      // aláírás: az elrendezés (tartományok + DB-változók) – ha megváltozik, a firmware nem tölti vissza a régi adatot
      retainSig = crc32(new TextEncoder().encode(retainRanges.map((r) => r.area + ':' + r.off + ':' + r.len + ':' + r.what).join('|')), 0);
      trailer = new Uint8Array(11 + retainRanges.length * 5);
      trailer.set([0x52, 0x54, 0x4E, 0x31], 0); // 'RTN1'
      trailer[4] = retainSig & 0xFF; trailer[5] = (retainSig >>> 8) & 0xFF; trailer[6] = (retainSig >>> 16) & 0xFF; trailer[7] = (retainSig >>> 24) & 0xFF;
      const sv = Math.max(1, Math.min(3600, dev.retainSaveS | 0 || 10));
      trailer[8] = sv & 0xFF; trailer[9] = sv >> 8;
      trailer[10] = retainRanges.length;
      retainRanges.forEach((r, i) => { const o = 11 + i * 5; trailer[o] = r.area; trailer[o + 1] = r.off & 0xFF; trailer[o + 2] = r.off >> 8; trailer[o + 3] = r.len & 0xFF; trailer[o + 4] = r.len >> 8; });
    }
    // külső analóg bemenetek: 'AIX1' sda scl db  db×(I-bájt u16, cím u8, csatorna u8, mód u8, erősítés u16 [1/10000], nullpont i16 [mV])
    let aixTrailer = new Uint8Array(0);
    if (aixList.length) {
      aixTrailer = new Uint8Array(7 + aixList.length * 9);
      aixTrailer.set([0x41, 0x49, 0x58, 0x31, +i2c.sda, +i2c.scl, aixList.length], 0);
      aixList.forEach((x, i) => {
        const o = 7 + i * 9, off = x.off & 0xFFFF;
        aixTrailer.set([x.ibyte & 0xFF, x.ibyte >> 8, x.ads, x.ch, x.mode, x.gain & 0xFF, x.gain >> 8, off & 0xFF, off >> 8], o);
      });
    }
    // Modbus RTU: 'MBR1' tx rx de(0xFF = nincs) baud-index formátum időtúllépés(u16, ms) db  db×(slave fc reg(u16) db cím(u16) állapot(u16) időköz(u16))
    let mbTrailer = new Uint8Array(0);
    if (modbus && (modbus.items.length || rtuPg.length)) {
      mbTrailer = new Uint8Array(12 + modbus.items.length * 11);
      mbTrailer.set([0x4D, 0x42, 0x52, 0x31, modbus.tx, modbus.rx, modbus.de, modbus.baudIdx, modbus.fmt, modbus.tmo & 0xFF, modbus.tmo >> 8, modbus.items.length], 0);
      modbus.items.forEach((x, i) => {
        mbTrailer.set([x.slave, x.fc, x.reg & 0xFF, x.reg >> 8, x.qty, x.off & 0xFF, x.off >> 8, x.st & 0xFF, x.st >> 8, x.per & 0xFF, x.per >> 8], 12 + i * 11);
      });
    }
    // HMI-panelek hálózaton (0.4.2): 'HMP1' időtúllépés(u16, ms) db  db×(ip[4] port(u16) frissítési idő(u16) állapot(u16) eszköznév[26])
    let hpTrailer = new Uint8Array(0);
    const tcpPanels = (ctx && ctx.panels) || [];
    if (tcpPanels.length) {
      if (tcpPanels.length > 4) errors.push({ where: 'modbus', index: -1, block: 'Hálózat', msg: `Hálózaton legfeljebb 4 HMI-panel köthető egy PLC-hez (most ${tcpPanels.length}).` });
      const list = tcpPanels.slice(0, 4);
      const iUsed = new Map();
      for (const pe of pinEntries.concat(expEntries)) { if (pe[0] === PIN_KIND.DI) iUsed.set(pe[1], 'DI'); if (pe[0] === PIN_KIND.AI) { iUsed.set(pe[1], 'AI'); iUsed.set(pe[1] + 1, 'AI'); } }
      for (const x of aixList) { iUsed.set(x.ibyte, 'ADS1115'); iUsed.set(x.ibyte + 1, 'ADS1115'); }
      if (modbus) for (const it of modbus.items) { if (it.st !== 0xFFFF) iUsed.set(it.st, 'Modbus-állapot'); if (!mbIsWrite(it.fc) && it.fc !== 80) for (let b = it.off; b < it.off + it.qty * 2; b++) iUsed.set(b, 'Modbus'); }
      hpTrailer = new Uint8Array(7 + list.length * 36);
      hpTrailer.set([0x48, 0x4D, 0x50, 0x31, 500 & 0xFF, 500 >> 8, list.length], 0);
      list.forEach((pn, k) => {
        const o = 7 + k * 36, w = { where: 'modbus', index: -1, device: pn.dev, block: 'Hálózat' };
        let st = 0xFFFF;
        if (pn.status) {
          const sa = parseAddress(pn.status);
          if (!sa || sa.area !== AREA.I || sa.width !== 1) errors.push(Object.assign({ msg: `${pn.devName}: érvénytelen állapotbájt-cím (${pn.status}).` }, w));
          else if (iUsed.has(sa.offset)) errors.push(Object.assign({ msg: `${pn.devName}: az állapotbájt (%IB${sa.offset}) már foglalt: ${iUsed.get(sa.offset)}.` }, w));
          else { st = sa.offset; iUsed.set(st, pn.devName); }
        }
        const ip = pn.ip ? pn.ip.split('.').map(Number) : [0, 0, 0, 0];
        const per = Math.max(50, Math.min(60000, Math.round(+pn.periodMs) || 200));
        hpTrailer.set(ip, o);
        hpTrailer.set([502 & 0xFF, 502 >> 8, per & 0xFF, per >> 8, st & 0xFF, st >> 8], o + 4);
        const nb = new TextEncoder().encode(pn.host || '').slice(0, 25);
        hpTrailer.set(nb, o + 10);
      });
    }
    // HMI-panelek változótáblái (0.4.3): minden panelnek saját HMI-je van (saját képernyők); a PLC csak a változók értékét
    // és a diagnosztikát cseréli vele. Az elvárt konfiguráció (mint a PROFINET-nél): panelenként a HTG1 változótábla –
    // ez a fehérlista (írni csak az írható M/DB-változót), a CRC32-je az aláírás, amit a panel is jelez.
    // 'HPT1' db(u8)  db×(hossz u16, HTG1-tábla) – sorrend: az RS485-ös panelek ('MBR1', fc 80), utána a hálózatiak ('HMP1')
    let ptTrailer = new Uint8Array(0);
    const panelTabs = [];
    for (const pn of rtuPanels.concat(tcpPanels.slice(0, 4))) {
      const w = { where: 'modbus', index: -1, device: pn.dev, block: 'Hálózat' };
      const hc = compileHmi(Object.assign({}, project, { hmi: pn.hmi || null }), { symCtx });
      // a panel HMI-hibái a PLC-nek csak figyelmeztetések (a hibás objektum nem kerül a táblába, a panel letöltése hibát ad)
      for (const x of hc.errors) warnings.push(Object.assign({}, w, x, { device: pn.dev, msg: `${pn.devName} (HMI-panel): ${x.msg}` }));
      panelTabs.push({ dev: pn.dev, name: pn.devName, bin: hc.tagsBin.length ? hc.tagsBin : new Uint8Array([0x48, 0x54, 0x47, 0x31, 0, 0]), tags: hc.tags.length });
    }
    if (panelTabs.length) {
      const n = panelTabs.reduce((a, t) => a + 2 + t.bin.length, 5);
      ptTrailer = new Uint8Array(n);
      ptTrailer.set([0x48, 0x50, 0x54, 0x31, panelTabs.length], 0);
      let o = 5;
      for (const t of panelTabs) { ptTrailer[o] = t.bin.length & 0xFF; ptTrailer[o + 1] = t.bin.length >> 8; ptTrailer.set(t.bin, o + 2); o += 2 + t.bin.length; t.sig = crc32(t.bin); }
    }
    // ---- Eszközök közti kommunikáció (0.6.0): 'MBS1' Modbus-szerver, 'MBT1' TáltosNet-partnerek, 'PGC1' PUT/GET-kapcsolatok,
    //      'DBD1' DB-jegyzék (a PUT/GET a távoli DB-t a számával címzi) ----
    const iTaken = new Map();
    for (const pe of pinEntries.concat(expEntries)) { if (pe[0] === PIN_KIND.DI) iTaken.set(pe[1], 'DI'); if (pe[0] === PIN_KIND.AI) { iTaken.set(pe[1], 'AI'); iTaken.set(pe[1] + 1, 'AI'); } }
    for (const x of aixList) { iTaken.set(x.ibyte, 'ADS1115'); iTaken.set(x.ibyte + 1, 'ADS1115'); }
    if (modbus) for (const it of modbus.items) { if (it.st !== 0xFFFF) iTaken.set(it.st, 'Modbus-állapot'); if (!mbIsWrite(it.fc) && it.fc !== 80) for (let b = it.off; b < it.off + it.qty * 2; b++) iTaken.set(b, 'Modbus'); }
    for (const pn of tcpPanels.slice(0, 4)) { const sa = parseAddress(pn.status || ''); if (sa && sa.area === AREA.I) iTaken.set(sa.offset, pn.devName); }
    const W8 = (arr, o, v) => { arr[o] = v & 0xFF; arr[o + 1] = (v >> 8) & 0xFF; };
    const putName = (arr, o, txt) => arr.set(new TextEncoder().encode(String(txt || '')).slice(0, 25), o);
    let mbsTrailer = new Uint8Array(0), dbdTrailer = new Uint8Array(0), mbtTrailer = new Uint8Array(0), pgcTrailer = new Uint8Array(0);
    let server = null;
    // a PUT/GET-hozzáférés engedélye (a partner védelmi beállítása) magával hozza a TáltosNet-szervert (502-es port):
    // az ipari PLC-ken sem kell külön szervert bekapcsolni, csak a hozzáférést engedélyezni
    const srvTcp = !!(srvCfg.tcp || srvCfg.putget);
    if (srvTcp || srvCfg.rtu) {
      const W = { where: 'comm', index: -1, block: 'Eszközkonfiguráció' };
      const E = (m) => errors.push(Object.assign({ msg: 'Modbus-szerver: ' + m }, W));
      const unit = +srvCfg.unit;
      if (!(unit >= 1 && unit <= 247) || unit !== Math.round(unit)) E('a saját slave-cím (unit) 1…247 lehet.');
      const areas = serverAreas(dev);
      if (areas.length > MBS_MAX_AREAS) E(`legfeljebb ${MBS_MAX_AREAS} átviteli terület lehet.`);
      if (!areas.length && !srvCfg.putget) warnings.push(Object.assign({ msg: 'Modbus-szerver: nincs egy átviteli terület sem – a master nem ér el semmit.' }, W));
      const wins = [], used = new Map();
      areas.slice(0, MBS_MAX_AREAS).forEach((a, k) => {
        const nm = `„${a.name}” terület`;
        if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(String(a.name || ''))) E(`${k + 1}. terület: a név betűvel kezdődjön, és csak betűt, számot, aláhúzást tartalmazzon (ékezet nélkül, mert PLC-változó lesz belőle).`);
        const o = parseOperand(String(a.addr || ''), symCtx);
        if (o.error || o.kind !== 'mem' || !(o.area === AREA.M || o.area === AREA.D) || o.type === T.BOOL || o.dyn) return E(`${nm}: a helyi kezdőcím M- vagy DB-beli bájt/szó legyen, pl. %MW100, %DB1.DBW0 vagy "Adatok".Puffer[0]${o.error ? ' (' + o.error + ')' : ''}.`);
        const n = a.words * 2;
        if (o.offset + n > AREA_SIZE[o.area]) return E(`${nm}: ${a.words} szó nem fér el a(z) ${o.addr || a.addr} címtől.`);
        if (o.area === AREA.D) { const di = dbByNum.get(o.db); if (di && o.offset + n > di.base + di.size) return E(`${nm}: ${a.words} szó (${n} bájt) kilóg a(z) DB${o.db} adatblokkból (${di.size} bájt).`); }
        for (let b = 0; b < n; b++) { const key = o.area + ':' + (o.offset + b); if (used.has(key)) { warnings.push(Object.assign({ msg: `Modbus-szerver: ${nm} átfed a(z) „${used.get(key)}” területtel.` }, W)); break; } }
        for (let b = 0; b < n; b++) used.set(o.area + ':' + (o.offset + b), a.name);
        if (o.area === AREA.M) maxM = Math.max(maxM, o.offset + n);
        wins.push({ reg: a.reg, words: a.words, area: o.area, off: o.offset, wr: a.dir === 'in', name: a.name });
      });
      let st = 0xFFFF;
      if (String(srvCfg.statusAddr || '').trim()) {
        const sa = parseAddress(srvCfg.statusAddr);
        if (!sa || sa.area !== AREA.I || sa.width !== 1 || sa.offset >= 64) E(`érvénytelen állapotbájt-cím (${srvCfg.statusAddr}), pl. %IB44.`);
        else if (iTaken.has(sa.offset)) E(`az állapotbájt (%IB${sa.offset}) már foglalt: ${iTaken.get(sa.offset)}.`);
        else { st = sa.offset; iTaken.set(st, 'Modbus-szerver állapota'); }
      }
      const wd = Math.max(0, Math.min(60000, Math.round(+srvCfg.wdMs) || 0));
      if (srvTcp) warnings.push(Object.assign({ warn: true, msg: srvCfg.tcp ? 'Modbus-szerver: a TáltosNet (Modbus TCP, 502-es port) jelszó nélküli – csak megbízható helyi hálózaton használd, a routeren soha ne nyiss rá portot.' : 'PUT/GET-hozzáférés: a távoli GET/PUT kérések (Modbus TCP, 502-es port) jelszó nélküliek – csak megbízható helyi hálózaton engedélyezd, a routeren soha ne nyiss rá portot.' }, W));
      const flags = (srvTcp ? 1 : 0) | (srvCfg.rtu ? 2 : 0) | (srvCfg.putget ? 4 : 0);
      const port = rtuSlavePort || { tx: 0xFF, rx: 0xFF, de: 0xFF, baudIdx: 0, fmt: 0 };
      mbsTrailer = new Uint8Array(16 + wins.length * 8);
      mbsTrailer.set([0x4D, 0x42, 0x53, 0x31, flags, unit & 0xFF], 0);
      W8(mbsTrailer, 6, wd); W8(mbsTrailer, 8, st);
      mbsTrailer.set([port.tx, port.rx, port.de, port.baudIdx, port.fmt, wins.length], 10);
      wins.forEach((w, i) => { const o = 16 + i * 8; W8(mbsTrailer, o, w.reg); W8(mbsTrailer, o + 2, w.words); mbsTrailer[o + 4] = w.area; mbsTrailer[o + 5] = w.wr ? 1 : 0; W8(mbsTrailer, o + 6, w.off); });
      server = { flags, unit, wd, st, wins };
      if (srvCfg.putget) {
        // az optimalizált elérésű DB-k kimaradnak: távolról (GET/PUT) nem érhetők el – a partner 5-ös STATUS-t kap
        const dbdList = dInitList.filter((d) => !d.optimized);
        dbdTrailer = new Uint8Array(6 + dbdList.length * 6);
        dbdTrailer.set([0x44, 0x42, 0x44, 0x31], 0); W8(dbdTrailer, 4, dbdList.length);
        dbdList.forEach((d, i) => { const o = 6 + i * 6; W8(dbdTrailer, o, d.num); W8(dbdTrailer, o + 2, d.base); W8(dbdTrailer, o + 4, d.size); });
      }
    }
    // TáltosNet-partnerek (a hozzám kötött slave PLC-k Modbus TCP-n): 'MBT1' időtúllépés(u16) db  db×38(ip[4] port(u16) unit tartalék
    // időköz(u16) állapot(u16) név[26])  tételek-db  db×8(partner fc reg(u16) db tartalék cím(u16))
    const tcpLinks = (ctx && ctx.tcpLinks) || [];
    if (tcpLinks.length) {
      const [maxP, maxI] = mbtLimits(project.device);
      if (tcpLinks.length > maxP) errors.push({ where: 'modbus', index: -1, block: 'Hálózat', msg: `TáltosNeten legfeljebb ${maxP} partner (slave PLC vagy Modbus TCP-s eszköz) köthető ehhez a PLC-hez (most ${tcpLinks.length}).` });
      const parts = tcpLinks.slice(0, maxP), items = [];
      const sts = [];
      parts.forEach((pn, k) => {
        const w = { where: 'modbus', index: -1, device: pn.dev, block: 'Hálózat' };
        let st = 0xFFFF;
        if (pn.status) {
          const sa = parseAddress(pn.status);
          if (!sa || sa.area !== AREA.I || sa.width !== 1) errors.push(Object.assign({ msg: `${pn.devName}: érvénytelen állapotbájt-cím (${pn.status}).` }, w));
          else if (iTaken.has(sa.offset)) errors.push(Object.assign({ msg: `${pn.devName}: az állapotbájt (%IB${sa.offset}) már foglalt: ${iTaken.get(sa.offset)}.` }, w));
          else { st = sa.offset; iTaken.set(st, pn.devName + ' állapota'); }
        }
        sts.push(st);
        for (const it of pn.items) {
          const a = parseAddress(it.addr), wr = mbIsWrite(it.fc);
          if (!a || a.offset + it.qty * 2 > 64) { errors.push(Object.assign({ msg: `${pn.devName}: a(z) ${it.qty} regiszter nem fér el a(z) ${it.addr} címtől.` }, w)); continue; }
          if (!wr) { let clash = null; for (let b = a.offset; b < a.offset + it.qty * 2; b++) if (iTaken.has(b)) { clash = b; break; }
            if (clash !== null) { errors.push(Object.assign({ msg: `${pn.devName}: a(z) %IB${clash} bájtot már használja: ${iTaken.get(clash)}.` }, w)); continue; }
            for (let b = a.offset; b < a.offset + it.qty * 2; b++) iTaken.set(b, pn.devName); }
          items.push({ p: k, fc: it.fc, reg: it.reg, qty: it.qty, off: a.offset });
        }
      });
      if (items.length > maxI) errors.push({ where: 'modbus', index: -1, block: 'Hálózat', msg: `TáltosNeten legfeljebb ${maxI} kérés lehet (most ${items.length}) – vonj össze átviteli területeket.` });
      const its = items.slice(0, maxI);
      mbtTrailer = new Uint8Array(7 + parts.length * 38 + 1 + its.length * 8);
      mbtTrailer.set([0x4D, 0x42, 0x54, 0x31], 0); W8(mbtTrailer, 4, 500); mbtTrailer[6] = parts.length;
      parts.forEach((pn, k) => {
        const o = 7 + k * 38, per = Math.max(50, Math.min(60000, Math.round(+pn.periodMs) || 200));
        mbtTrailer.set(pn.ip ? pn.ip.split('.').map(Number) : [0, 0, 0, 0], o);
        W8(mbtTrailer, o + 4, MB_TCP_PORT); mbtTrailer[o + 6] = pn.unit & 0xFF; W8(mbtTrailer, o + 8, per); W8(mbtTrailer, o + 10, sts[k]);
        putName(mbtTrailer, o + 12, pn.host);
      });
      let o = 7 + parts.length * 38;
      mbtTrailer[o++] = its.length;
      for (const it of its) { mbtTrailer.set([it.p, it.fc, it.reg & 0xFF, it.reg >> 8, it.qty, 0, it.off & 0xFF, it.off >> 8], o); o += 8; }
    }
    // PUT/GET-kapcsolatok: 'PGC1' db  db×38(id(u16) fajta(0 TCP, 1 RTU) unit ip[4] port(u16) időtúllépés(u16) név[26])
    const pgConns = ((ctx && ctx.pgConns) || []).slice(0, PG_MAX_CONNS);
    if (ctx && ctx.pgConns && ctx.pgConns.length > PG_MAX_CONNS) errors.push({ where: 'comm', index: -1, block: 'Eszközkonfiguráció', msg: `Legfeljebb ${PG_MAX_CONNS} PUT/GET-kapcsolat lehet.` });
    for (const id of st.pgIds) if (!pgConns.some((c) => c.id === id)) errors.push({ where: 'comm', index: -1, block: 'Eszközkonfiguráció', msg: `A programban GET/PUT hivatkozik a(z) ${connIdText(id)} (${id}) azonosítójú kapcsolatra, de nincs ilyen a PLC kapcsolattáblájában – válaszd ki vagy hozd létre a GET/PUT doboz konfigurációjában (Kapcsolati paraméterek).` });
    if (pgConns.length && (st.pgIds.size || st.pgDyn)) {
      pgcTrailer = new Uint8Array(5 + pgConns.length * 38);
      pgcTrailer.set([0x50, 0x47, 0x43, 0x31, pgConns.length], 0);
      pgConns.forEach((c, k) => {
        const o = 5 + k * 38;
        W8(pgcTrailer, o, c.id); pgcTrailer[o + 2] = c.kind; pgcTrailer[o + 3] = c.unit & 0xFF;
        pgcTrailer.set(c.ip ? c.ip.split('.').map(Number) : [0, 0, 0, 0], o + 4);
        W8(pgcTrailer, o + 8, MB_TCP_PORT); W8(pgcTrailer, o + 10, c.tmo || 1000);
        putName(pgcTrailer, o + 12, c.host);
      });
    }
    const commBytes = mbsTrailer.length + mbtTrailer.length + pgcTrailer.length + dbdTrailer.length;
    // ---- TáltosNet-interfész (0.10.0): 'IPC1' – IP-cím / eszköznév a projektből (a firmware letöltéskor alkalmazza) ----
    for (const m of checkNetIf(dev)) errors.push({ where: 'device', index: -1, block: 'Eszközkonfiguráció', netIf: true, msg: `TáltosNet-interfész: ${m}` });
    const ipcBytes = ipcTrailer(dev);
    for (const m of checkClockCfg(clockCfgOf(dev))) errors.push({ where: 'device', index: -1, block: 'Eszközkonfiguráció', clock: true, msg: `Pontos idő: ${m}` });
    const tmzBytes = tmzTrailer(dev, st.usesClock);
    if (tmzBytes.length) st.fw0120 = true;
    // ---- megszakítás-OB-k és hardveres események (fw 0.13.0): 'IRQ1' ----
    const irqObs = table.map((t, i) => ({ i, b: t.block, k: obKindOf(t.block) })).filter((x) => x.k && OB_KINDS[x.k].code);
    const hwEv = hwEventsOf(dev);
    for (const ev of hwEv) {
      if (!ev.ob) continue;
      const ob = irqObs.find((x) => x.b.number === ev.ob && x.k === 'hw');
      if (!ob) errors.push({ where: 'device', index: -1, block: 'Eszközkonfiguráció', msg: `Hardveres megszakítás (${ev.name}, ${ev.addr}): az OB${ev.ob} nem létező hardveres megszakítás-OB.` });
    }
    if (hwEv.length && !irqObs.some((x) => x.k === 'hw')) warnings.push({ where: 'device', msg: 'Hardveres megszakítás van beállítva, de nincs hardveres megszakítás-OB (OB40…).' });
    let irqBytes = new Uint8Array(0);
    if (irqObs.length || hwEv.length || st.usesIrq) {
      irqBytes = new Uint8Array(5 + irqObs.length * 12 + 1 + hwEv.length * 8);
      irqBytes.set([0x49, 0x52, 0x51, 0x31], 0);
      irqBytes[4] = irqObs.length;
      irqObs.forEach((x, n) => {
        const o = 5 + n * 12, c = obCycleOf(x.b);
        irqBytes[o] = x.i & 255; irqBytes[o + 1] = x.i >> 8; irqBytes[o + 2] = OB_KINDS[x.k].code;
        irqBytes[o + 3] = x.b.number & 255; irqBytes[o + 4] = x.b.number >> 8; irqBytes[o + 5] = obPrioOf(x.b);
        const cy = x.k === 'cyclic' ? c.cycleMs : 0, ph = x.k === 'cyclic' ? c.phaseMs : 0;
        irqBytes[o + 6] = cy & 255; irqBytes[o + 7] = (cy >> 8) & 255; irqBytes[o + 8] = (cy >> 16) & 255; irqBytes[o + 9] = cy >>> 24;
        irqBytes[o + 10] = ph & 255; irqBytes[o + 11] = (ph >> 8) & 255;
      });
      let o = 5 + irqObs.length * 12;
      irqBytes[o++] = hwEv.length;
      for (const ev of hwEv) { irqBytes.set([ev.ev, ev.byte, ev.bit, ev.edge, ev.gpio & 255, (ev.inv ? 1 : 0) | ((filterIndex(ev.filter) & 15) << 4), ev.ob & 255, ev.ob ? ev.ob >> 8 : 0xFF], o); if (!ev.ob) irqBytes[o + 6] = 0xFF; o += 8; }
      st.fw0130 = true;
    }
    // ---- hardverazonosítók a DPRD_DAT / DPWR_DAT-hoz (fw 0.15.0): 'HWI1' db, db×12 (azonosító u16, I-eltolás u16, I-hossz, Q-eltolás u16, Q-hossz,
    // állapotbájt u16, olvasási és írási állapot-maszk) ----
    let hwiBytes = new Uint8Array(0);
    if (st.usesDp) {
      const list = hwList.slice(0, 32);
      hwiBytes = new Uint8Array(5 + list.length * 12);
      hwiBytes.set([0x48, 0x57, 0x49, 0x31, list.length], 0);
      list.forEach((x, k) => hwiBytes.set([x.id & 255, x.id >> 8, x.iOff & 255, x.iOff >> 8, Math.min(255, x.iLen), x.qOff & 255, x.qOff >> 8, Math.min(255, x.qLen), x.st & 255, x.st >> 8, x.rd, x.wr], 5 + k * 12));
    }
    // ---- távoli I/O-állomások (0.32.0, csak a szimulátor és a Gyár használja): 'STN1' db, db×54 (0 RS485 / 1 Ethernet, slave-cím, ip[4], beállítások 16 bájt, eszköznév[32]) ----
    const stList = ((ctx || {}).stations || []).slice(0, 64), stnBytes = new Uint8Array(stList.length ? 5 + stList.length * 54 : 0);
    if (stList.length) {
      stnBytes.set([0x53, 0x54, 0x4E, 0x31, stList.length]);
      stList.forEach((x, k) => { const o = 5 + k * 54; stnBytes[o] = x.eth ? 1 : 0; stnBytes[o + 1] = x.unit & 255; if (IPV4_RE.test(x.ip)) stnBytes.set(x.ip.split('.').map(Number), o + 2); stnBytes.set(x.pdu.slice(6, 22), o + 6); stnBytes.set(new TextEncoder().encode(x.host).slice(0, 32), o + 22); });
    }
    const ethBytes = ethTrailer(dev), comBytes = commLoadTrailer(dev);
    const total = header + pinBytes + tblBytes + dInit.length + e.b.length + trailer.length + aixTrailer.length + mbTrailer.length + hpTrailer.length + ptTrailer.length + commBytes + ipcBytes.length + tmzBytes.length + irqBytes.length + hwiBytes.length + ethBytes.length + comBytes.length + stnBytes.length;
    const maxImage = maxImageOf(dev);
    if (total > maxImage) errors.push({ msg: `A program túl nagy (${total} bájt, max. ${maxImage}).` });
    const img = new Uint8Array(total);
    img.set([0x54, 0x50, 0x4C, 0x43], 0); // 'TPLC'
    img[4] = 2;
    // ciklus: 0 = szabadon futó (S7-1200 alapértelmezés), különben minimális ciklusidő ms-ban;
    // a 46. bájttól a ciklusidő-felügyelet (max. ciklusidő, ms)
    img[5] = Math.max(0, Math.min(100, dev.minCycleMs | 0));
    const w16 = (o, v) => { img[o] = v & 0xFF; img[o + 1] = (v >> 8) & 0xFF; };
    w16(6, imgPins.length);
    w16(8, e.b.length);
    w16(10, st.traceCount);
    w16(12, st.xTop);
    w16(14, maxM);
    img.set(nameBytes.slice(0, 15), 16);
    w16(36, table.length);
    w16(38, dInit.length);
    w16(40, lMax);
    w16(42, main ? codeBlocks.indexOf(main) : 0);
    w16(44, startup ? codeBlocks.indexOf(startup) : 0xFFFF);
    w16(46, Math.max(1, Math.min(6000, dev.maxCycleMs | 0 || 150)));
    let p = header;
    for (const pe of imgPins) { img.set(pe, p); p += 5; }
    for (const t of table) { w16(p, t.entry); w16(p + 2, t.frame); w16(p + 4, t.flags); p += 6; }
    img.set(dInit, p); p += dInit.length;
    img.set(e.b, p); p += e.b.length;
    img.set(trailer, p); p += trailer.length;
    img.set(aixTrailer, p); p += aixTrailer.length;
    img.set(mbTrailer, p); p += mbTrailer.length;
    img.set(hpTrailer, p); p += hpTrailer.length;
    img.set(ptTrailer, p); p += ptTrailer.length;
    for (const tr of [mbsTrailer, mbtTrailer, pgcTrailer, dbdTrailer, ipcBytes, tmzBytes, irqBytes, hwiBytes, ethBytes, comBytes, stnBytes]) { img.set(tr, p); p += tr.length; }
    const crc = crc32(img, 36);
    img[32] = crc & 0xFF; img[33] = (crc >>> 8) & 0xFF; img[34] = (crc >>> 16) & 0xFF; img[35] = (crc >>> 24) & 0xFF;

    const ifaces = {};
    for (const b of codeBlocks) { const l = ifl.get(b.id); ifaces[b.id] = { locals: l.locals, params: l.params, frame: l.frame, instSize: l.instSize, insts: blockInsts.get(b.id) || st.instances }; }
    return {
      // a programhoz szükséges legkisebb firmware-verzió (új utasítások miatt)
      minFirmware: comBytes.length ? '0.16.5' : ethBytes.length ? '0.16.0' : st.fw0150 ? '0.15.0' : st.fw0140 ? '0.14.0' : st.fw0130 ? '0.13.0' : st.fw0120 ? '0.12.0' : st.fw0110 ? '0.11.0' : st.e.fw0100 ? '0.10.0' : st.fw091 ? '0.9.1' : st.fw090 ? '0.9.0' : ipcBytes.length ? '0.8.0' : st.fw051 ? '0.5.1' : commBytes || st.fw050 ? '0.5.0' : ptTrailer.length ? '0.4.3' : st.fw041 ? '0.4.1' : st.fw040 ? '0.4.0' : mbTrailer.length ? '0.3.9' : aixList.length ? '0.2.7' : retainRanges.length || pfPin ? '0.2.6' : sysCfg ? '0.2.5' : '0.2.0',
      netIf: ipcBytes.length ? netIfOf(dev) : null, eth: ethBytes.length ? Object.assign({ primary: !!(ethBytes[4] & 1) }, ethPinsOf(dev)) : null,
      aix: aixList, i2c, modbus, panelTabs, server, tcpLinks: mbtTrailer.length ? tcpLinks : [], pgConns,
      retain: { ranges: retainRanges, bytes: retainTotal, sig: retainSig },
      ok: errors.length === 0, errors, warnings, image: img, crc, traceMap: st.traceMap, traceCount: st.traceCount,
      xSize: st.xTop, maxM, dSize: dInit.length, codeSize: e.b.length,
      instances: Array.from(st.instances.values()).concat(fbInstances), symbols: sym, symCtx,
      dbs, ifaces, blocks: codeBlocks.map((b) => b.id),
    };
  }

  // verziók összehasonlítása: '0.2.10' > '0.2.9'
  function versionLess(a, b) {
    const pa = String(a || '0').split('.').map((x) => parseInt(x, 10) || 0), pb = String(b || '0').split('.').map((x) => parseInt(x, 10) || 0);
    for (let i = 0; i < 3; i++) { if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) < (pb[i] || 0); }
    return false;
  }
  function readImageHeader(img) {
    if (img.length < 48 || img[0] !== 0x54 || img[1] !== 0x50 || img[2] !== 0x4C || img[3] !== 0x43 || img[4] !== 2) return null;
    const r16 = (o) => img[o] | (img[o + 1] << 8);
    const nameEnd = img.indexOf(0, 16);
    const h = {
      version: img[4], minCycleMs: img[5], maxCycleMs: r16(46) || 150, pinCount: r16(6), codeLen: r16(8), traceCount: r16(10), xSize: r16(12), mSize: r16(14),
      name: new TextDecoder().decode(img.slice(16, nameEnd >= 16 && nameEnd < 32 ? nameEnd : 31)),
      crc: (img[32] | (img[33] << 8) | (img[34] << 16) | (img[35] << 24)) >>> 0,
      blockCount: r16(36), dSize: r16(38), lSize: r16(40), mainIdx: r16(42), startupIdx: r16(44),
      pinsAt: 48,
    };
    h.tableAt = 48 + h.pinCount * 5;
    h.dInitAt = h.tableAt + h.blockCount * 6;
    h.codeAt = h.dInitAt + h.dSize;
    h.blocks = [];
    for (let i = 0; i < h.blockCount; i++) { const o = h.tableAt + i * 6; h.blocks.push({ entry: r16(o), frame: r16(o + 2), flags: r16(o + 4) }); }
    // remanens függelék ('RTN1')
    let t = h.codeAt + h.codeLen;
    h.retain = []; h.aix = [];
    const tag = (a) => img.length > t + 3 && String.fromCharCode(img[t], img[t + 1], img[t + 2], img[t + 3]) === a;
    if (img.length > t + 10 && tag('RTN1')) {
      h.retainSig = (img[t + 4] | (img[t + 5] << 8) | (img[t + 6] << 16) | (img[t + 7] << 24)) >>> 0;
      h.retainSaveS = r16(t + 8);
      for (let i = 0; i < img[t + 10]; i++) { const o = t + 11 + i * 5; h.retain.push({ area: img[o], off: r16(o + 1), len: r16(o + 3) }); }
      t += 11 + img[t + 10] * 5;
    }
    if (img.length >= t + 7 && tag('AIX1')) {
      h.i2c = { sda: img[t + 4], scl: img[t + 5] };
      for (let i = 0; i < img[t + 6]; i++) { const o = t + 7 + i * 9; h.aix.push({ ibyte: r16(o), ads: img[o + 2], ch: img[o + 3], mode: img[o + 4], gain: r16(o + 5), off: (r16(o + 7) << 16) >> 16 }); }
      t += 7 + img[t + 6] * 9;
    }
    if (img.length >= t + 12 && tag('MBR1')) {
      h.modbus = { tx: img[t + 4], rx: img[t + 5], de: img[t + 6], baud: MB_BAUDS[img[t + 7] & 7], format: MB_FORMATS[img[t + 8] & 3], timeoutMs: r16(t + 9), items: [] };
      for (let i = 0; i < img[t + 11]; i++) { const o = t + 12 + i * 11; h.modbus.items.push({ slave: img[o], fc: img[o + 1], reg: r16(o + 2), qty: img[o + 4], off: r16(o + 5), st: r16(o + 7), per: r16(o + 9) }); }
      t += 12 + img[t + 11] * 11;
    }
    if (img.length >= t + 7 && tag('HMP1')) {
      h.panels = [];
      for (let i = 0; i < img[t + 6]; i++) {
        const o = t + 7 + i * 36, nm = img.slice(o + 10, o + 36), z = nm.indexOf(0);
        h.panels.push({ ip: Array.from(img.slice(o, o + 4)).join('.'), port: r16(o + 4), per: r16(o + 6), st: r16(o + 8), host: new TextDecoder().decode(z >= 0 ? nm.slice(0, z) : nm) });
      }
      t += 7 + img[t + 6] * 36;
    }
    if (img.length >= t + 5 && tag('HPT1')) {
      h.panelTabs = [];
      let o = t + 5;
      for (let i = 0; i < img[t + 4] && o + 2 <= img.length; i++) {
        const len = r16(o), bin = img.slice(o + 2, o + 2 + len);
        h.panelTabs.push({ tags: len >= 6 ? bin[4] | (bin[5] << 8) : 0, sig: crc32(bin) });
        o += 2 + len;
      }
      t = o;
    }
    const nameAt = (o) => { const nm = img.slice(o, o + 26), z = nm.indexOf(0); return new TextDecoder().decode(z >= 0 ? nm.slice(0, z) : nm); };
    // eszközök közti kommunikáció (0.6.0)
    if (img.length >= t + 16 && tag('MBS1')) {
      const n = img[t + 15];
      h.mbServer = { flags: img[t + 4], unit: img[t + 5], wd: r16(t + 6), st: r16(t + 8), tx: img[t + 10], rx: img[t + 11], de: img[t + 12], baud: MB_BAUDS[img[t + 13] & 7], format: MB_FORMATS[img[t + 14] & 3], wins: [], dbs: [] };
      for (let i = 0; i < n; i++) { const o = t + 16 + i * 8; h.mbServer.wins.push({ reg: r16(o), words: r16(o + 2), area: img[o + 4], wr: !!(img[o + 5] & 1), off: r16(o + 6) }); }
      t += 16 + n * 8;
    }
    if (img.length >= t + 8 && tag('MBT1')) {
      const np = img[t + 6];
      h.tcpLinks = [];
      for (let i = 0; i < np; i++) { const o = t + 7 + i * 38; h.tcpLinks.push({ ip: Array.from(img.slice(o, o + 4)).join('.'), port: r16(o + 4), unit: img[o + 6], per: r16(o + 8), st: r16(o + 10), host: nameAt(o + 12), items: [] }); }
      let o = t + 7 + np * 38;
      const ni = img[o++];
      for (let i = 0; i < ni; i++, o += 8) { const p = h.tcpLinks[img[o]]; if (p) p.items.push({ fc: img[o + 1], reg: r16(o + 2), qty: img[o + 4], off: r16(o + 6) }); }
      t = o;
    }
    if (img.length >= t + 5 && tag('PGC1')) {
      h.pgConns = [];
      for (let i = 0; i < img[t + 4]; i++) { const o = t + 5 + i * 38; h.pgConns.push({ id: r16(o), kind: img[o + 2], unit: img[o + 3], ip: Array.from(img.slice(o + 4, o + 8)).join('.'), port: r16(o + 8), tmo: r16(o + 10), host: nameAt(o + 12) }); }
      t += 5 + img[t + 4] * 38;
    }
    if (img.length >= t + 6 && tag('DBD1')) {
      const n = r16(t + 4), dbs = [];
      for (let i = 0; i < n; i++) { const o = t + 6 + i * 6; dbs.push({ no: r16(o), off: r16(o + 2), size: r16(o + 4) }); }
      if (h.mbServer) h.mbServer.dbs = dbs;
      t += 6 + n * 6;
    }
    if (img.length >= t + 49 && tag('IPC1')) {
      const f = img[t + 4], q = (o) => Array.from(img.slice(o, o + 4)).join('.'), nm = img.slice(t + 17, t + 49), z = nm.indexOf(0);
      h.netIf = { ipProject: !!(f & 1), nameProject: !!(f & 2), ip: f & 1 ? q(t + 5) : '', mask: f & 1 ? q(t + 9) : '', gw: f & 4 ? q(t + 13) : '', name: f & 2 ? new TextDecoder().decode(z >= 0 ? nm.slice(0, z) : nm) : '' };
      t += 49;
    }
    if (img.length >= t + 38 && tag('TMZ1')) {
      const s16 = (o) => (r16(o) << 16) >> 16;
      h.tz = { off: s16(t + 4), dstOff: s16(t + 6), dst: !!(img[t + 8] & 1), start: Array.from(img.slice(t + 9, t + 14)), end: Array.from(img.slice(t + 14, t + 19)) };
      h.ntp = { on: !!(img[t + 8] & 2), servers: [], intervalS: r16(t + 20) };
      for (let i = 0; i < img[t + 19] && i < 4; i++) h.ntp.servers.push(Array.from(img.slice(t + 22 + i * 4, t + 26 + i * 4)).join('.'));
      t += 38;
    }
    if (img.length >= t + 6 && tag('IRQ1')) {
      const n = img[t + 4];
      h.irq = [];
      for (let i = 0; i < n; i++) { const o = t + 5 + i * 12; h.irq.push({ blk: r16(o), kind: img[o + 2], ob: r16(o + 3), prio: img[o + 5], cycle: (img[o + 6] | (img[o + 7] << 8) | (img[o + 8] << 16) | (img[o + 9] << 24)) >>> 0, phase: r16(o + 10) }); }
      let o = t + 5 + n * 12;
      const m = img[o++];
      h.hwEv = [];
      for (let i = 0; i < m; i++, o += 8) h.hwEv.push({ ev: img[o], byte: img[o + 1], bit: img[o + 2], edge: img[o + 3], gpio: img[o + 4], inv: img[o + 5] & 1, ob: img[o + 7] === 0xFF && img[o + 6] === 0xFF ? 0 : r16(o + 6) });
      t = o;
    }
    h.hwi = [];
    if (img.length >= t + 5 && tag('HWI1')) {
      for (let i = 0; i < img[t + 4]; i++) { const o = t + 5 + i * 12; h.hwi.push({ id: r16(o), iOff: r16(o + 2), iLen: img[o + 4], qOff: r16(o + 5), qLen: img[o + 7], st: r16(o + 8), rd: img[o + 10], wr: img[o + 11] }); }
      t += 5 + img[t + 4] * 12;
    }
    if (img.length >= t + 9 && tag('ETH1')) { h.eth = { primary: !!(img[t + 4] & 1), sclk: img[t + 5], miso: img[t + 6], mosi: img[t + 7], cs: img[t + 8] }; t += 9; }
    h.commLoad = COMM_LOAD.def;
    if (img.length >= t + 5 && tag('COM1')) { h.commLoad = img[t + 4]; t += 5; }
    h.stations = [];
    if (img.length >= t + 5 && tag('STN1')) for (let i = 0; i < img[t + 4]; i++) {
      const o = t + 5 + i * 54, eth = img[o] === 1; if (o + 54 > img.length) break;
      h.stations.push({ eth, unit: img[o + 1], ip: eth ? Array.from(img.slice(o + 2, o + 6)).join('.') : '', host: new TextDecoder().decode(img.slice(o + 22, o + 54)).replace(/\0.*$/, ''), wd: img[o + 6] << 8 | img[o + 7], pdu: [16, ST_REG >> 8, ST_REG & 255, 0, 8, 16].concat(Array.from(img.slice(o + 6, o + 22))) });
    }
    return h;
  }

  // ---- Online–offline összevetés (Studio 0.10.0, fw 0.8.0; TIA: „Összehasonlítás: online/offline”) ----
  // A letöltéskor a Studio a PLC-re írja (/proj.sig, HMI_FILE.SIG) a projekt aláírásait: a programkép CRC-je, a CPU-típus,
  // a hardverkonfiguráció (lábak, ciklus, függelékek: kommunikáció, IP…), a PLC-változók és blokkonként a forrás CRC-je.
  // Összevetéskor ugyanezt számolja az offline projektre, és blokkonként (típus + szám) hasonlít.
  const sigOf = (o) => crc32(new TextEncoder().encode(JSON.stringify(o, (k, v) => (k && k[0] === '_' ? undefined : v))), 0);
  function projectSig(plc, compiled) {
    const img = compiled.image, h = readImageHeader(img);
    const hwParts = [img.slice(5, 6), img.slice(46, 48), img.slice(h.pinsAt, h.tableAt), img.slice(h.codeAt + h.codeLen)];
    const hwBytes = new Uint8Array(hwParts.reduce((a, x) => a + x.length, 0)); let o = 0;
    for (const x of hwParts) { hwBytes.set(x, o); o += x.length; }
    return {
      v: 1, crc: compiled.crc >>> 0, studio: VERSION, cpu: (plc.device && plc.device.cpu) || '', name: (plc.device && plc.device.name) || '',
      hw: crc32(hwBytes, 0), tags: sigOf(plc.tags || []), watch: sigOf(plc.watch || []),
      blocks: (plc.blocks || []).map((b) => [b.type, +b.number || 0, b.name, sigOf(b)]),
    };
  }
  // sor: { kind: 'hw' | 'tags' | 'block', type, number, name, st: 'same' | 'diff' | 'offline' (csak offline) | 'online' (csak online) }
  function compareSig(off, on) {
    const rows = [];
    const st = (a, b) => (a === b ? 'same' : 'diff');
    rows.push({ kind: 'hw', name: 'Hardverkonfiguráció (eszköz, lábak, kommunikáció, TáltosNet-interfész)', st: st(off.hw, on.hw) });
    rows.push({ kind: 'tags', name: 'PLC-változók', st: st(off.tags, on.tags) });
    const key = (b) => b[0] + ':' + b[1];
    const onMap = new Map((on.blocks || []).map((b) => [key(b), b]));
    for (const b of off.blocks) {
      const x = onMap.get(key(b));
      rows.push({ kind: 'block', type: b[0], number: b[1], name: b[2], onName: x ? x[2] : '', st: x ? st(b[3], x[3]) : 'offline' });
      onMap.delete(key(b));
    }
    for (const x of onMap.values()) rows.push({ kind: 'block', type: x[0], number: x[1], name: x[2], onName: x[2], st: 'online' });
    return rows;
  }

  // Régi és hiányos projektek kiegészítése (azonosítók, interfész, OB1)
  function normalizeProject(p) {
    if (!Array.isArray(p.types)) p.types = [];
    p.blocks = p.blocks || [];
    if (p.device) normalizeComm(p);
    let ob1 = p.blocks.find((b) => b.type === 'OB' && (b.number === 1 || b.number === undefined));
    if (!ob1) { ob1 = { name: 'Main', type: 'OB', number: 1, lang: 'LAD', networks: [] }; p.blocks.unshift(ob1); }
    for (const b of p.blocks) {
      if (!b.id) b.id = newId();
      if (b.number === undefined) b.number = b.type === 'OB' ? 1 : 1;
      if (b.type === 'DB') { if (!b.instanceOf) b.vars = b.vars || []; continue; }
      b.lang = b.lang || 'LAD';
      b.networks = b.networks || [];
      b.iface = b.iface || {};
      for (const sname of IFACE_SECTIONS[b.type] || []) b.iface[sname] = b.iface[sname] || [];
      if (b.type === 'FC' && !b.iface.Return) b.iface.Return = 'Void';
      for (const n of b.networks) { if (!n.id) n.id = newId(); if (!n.root) n.root = { t: 'S', items: [] }; ensureIds(n.root); }
      // Studio 0.10.6: a GET/PUT-nak (TIA V20 szerint) nincs BUSY kimenete – a régi bekötést elvesszük, és a betöltés jelzi
      for (const n of b.networks) walk(n.root, (el) => {
        if (el && el.t === 'B' && (el.k === 'GET' || el.k === 'PUT') && el.pins && 'BUSY' in el.pins) {
          const v = String(el.pins.BUSY || '').trim();
          delete el.pins.BUSY;
          if (v) { const list = p.pgBusyDropped || []; list.push(`${b.name}: ${el.k} BUSY = ${v}`); Object.defineProperty(p, 'pgBusyDropped', { value: list, enumerable: false, configurable: true }); }
        }
      });
    }
    p.watch = p.watch || [];
    p.tags = p.tags || [];
    if (p.hmi) normalizeHmi(p); else p.hmi = null;   // a HMI opcionális eszköz (0.4.0-tól)
    // ciklusbeállítás: 0.2.4-től szabadon futó ciklus az alap (mint az S7-1200); a régi 5 ms-os alapértéket átállítjuk
    if (p.device && !p.device.cycleCfg) {
      if (p.device.minCycleMs === undefined || p.device.minCycleMs === 5) {
        if (p.device.minCycleMs === 5) Object.defineProperty(p, 'cycleMigrated', { value: true, enumerable: false, configurable: true });
        p.device.minCycleMs = 0;
      }
      if (!p.device.maxCycleMs) p.device.maxCycleMs = 150;
      p.device.cycleCfg = 2;
    }
    // 0.2.3 előtti hiba javítása: a "DB".Változó operandus végére egy fölös " került, és ilyen nevű
    // PLC-változó jött létre (pl. Data_block_1".Számláló). Ha a DB-ben van ilyen változó, helyreállítjuk.
    const dbVars = new Map();
    for (const b of p.blocks) if (b.type === 'DB' && Array.isArray(b.vars)) for (const v of b.vars) if (v && v.name) dbVars.set((b.name + '".' + v.name).toLowerCase(), '"' + b.name + '".' + v.name);
    if (dbVars.size) {
      let fixed = 0;
      const fix = (t) => {
        const m = /^"([^"]+"\.[^"]+)"$/.exec(String(t || '').trim());
        const ok = m && dbVars.get(m[1].toLowerCase());
        if (ok) { fixed++; return ok; }
        return t;
      };
      for (const b of p.blocks) for (const n of b.networks || []) if (n.root) walk(n.root, (el) => {
        if (el.op) el.op = fix(el.op);
        if (el.mem) el.mem = fix(el.mem);
        if (el.pins) for (const k of Object.keys(el.pins)) el.pins[k] = fix(el.pins[k]);
      });
      for (const w of p.watch) for (const r of w.rows || []) r.op = fix(r.op);
      const before = p.tags.length;
      p.tags = p.tags.filter((t) => !(t.name && dbVars.has(String(t.name).toLowerCase())));
      if (fixed || before !== p.tags.length) Object.defineProperty(p, 'dbRefsFixed', { value: fixed + (before - p.tags.length), enumerable: false, configurable: true });
    }
    for (const b of p.blocks) for (const nw of b.networks || []) if (nw.root) syncTaps(nw.root);
    // Régi, módosítatlan alapkiosztás cseréje az aktuálisra (pl. C6 SuperMini: 0.2.1-ig GPIO21-23 is kellett)
    const prof = p.device && PROFILES[p.device.profile];
    if (prof && prof.legacyPins && Array.isArray(p.device.pins)) {
      const sig = (pins) => pins.map((x) => x.kind + x.gpio).sort().join(',');
      const cur = sig(p.device.pins);
      if (prof.legacyPins.some((l) => l.slice().sort().join(',') === cur)) {
        // csak akkor állítjuk át, ha a program nem használ olyan címet, ami az új kiosztásban már nincs
        const target = prof.legacyTarget || prof.pins;
        const newAddr = new Set(target.map((x) => x.addr));
        const gone = p.device.pins.map((x) => x.addr).filter((a) => a && !newAddr.has(a));
        const text = JSON.stringify(p.blocks) + JSON.stringify(p.tags || []);
        const usedGone = gone.filter((a) => new RegExp(a.replace(/[%.]/g, (c) => '\\' + c) + '(?![0-9])').test(text));
        if (!usedGone.length) {
          p.device.pins = cloneTree(target);
          Object.defineProperty(p, 'pinsMigrated', { value: true, enumerable: false, configurable: true });
        }
      }
    }
    if (p.device && isVirtual(p.device)) { if (!Array.isArray(p.device.modules)) p.device.modules = catalogPlc(SIM_CPU).modules(); syncRack(p.device); }
    return p;
  }

  // ------------------------------------------------------------------
  // Virtuális gép (a firmware-rel bitre azonos viselkedés!)
  // ------------------------------------------------------------------
  const f32 = new Float32Array(1);
  const u32v = new Uint32Array(f32.buffer);
  const bitsToFloat = (u) => { u32v[0] = u >>> 0; return f32[0]; };
  const floatToBits = (f) => { f32[0] = f; return u32v[0]; };

  function wrapType(type, v) {
    switch (vmT(type)) {
      case T.BOOL: return v ? 1 : 0;
      case T.BYTE: case T.USINT: return v & 0xFF;
      case T.WORD: case T.UINT: return v & 0xFFFF;
      case T.DWORD: case T.UDINT: return v >>> 0;
      case T.INT: return (v << 16) >> 16;
      case T.SINT: return (v << 24) >> 24;
      case T.DINT: case T.TIME: return v | 0;
      case T.REAL: return Math.fround(v);
      case T.LREAL: return +v;
    }
    return v;
  }
  // Real/LReal -> egész a céltípusra: UDInt-nél 0..4294967295 közé telít, a többinél a régi (int32) viselkedés
  function realToIntT(as, v) {
    if (vmT(as) !== T.UDINT) return realToInt(v);
    if (!isFinite(v)) return 0;
    if (v >= 4294967295) return 4294967295;
    if (v <= 0) return 0;
    return Math.trunc(v);
  }
  // LReal (8 bájt, big-endian IEEE 754 double)
  const f64buf = new DataView(new ArrayBuffer(8));
  function bytesToDouble(m, o) { for (let i = 0; i < 8; i++) f64buf.setUint8(i, m[o + i]); return f64buf.getFloat64(0); }
  function doubleToBytes(x) { f64buf.setFloat64(0, x !== x ? NaN : x); const out = []; for (let i = 0; i < 8; i++) out.push(f64buf.getUint8(i)); if (x !== x) return [0x7F, 0xF8, 0, 0, 0, 0, 0, 0]; return out; }
  // REAL -> egész konverzió (C-vel azonos: csonkolás, telítés nélkül tartományon belül)
  function realToInt(v) {
    if (!isFinite(v)) return 0;
    if (v >= 2147483647) return 2147483647;
    if (v <= -2147483648) return -2147483648;
    return Math.trunc(v);
  }

  class VM {
    constructor() {
      this.mem = { 0: new Uint8Array(64), 1: new Uint8Array(64), 2: new Uint8Array(1024), 3: new Uint8Array(2048), 6: new Uint8Array(8192), 7: new Uint8Array(2048) };
      this.trace = new Uint8Array(MAX_TRACE / 8);
      this.stack = new Uint8Array(64);
      this.slots = [];   // OP_IDX: tömbelem-rések (terület, eltolás, bit, hátralévő elemek)
      this.clearSlots();
      this.idxErrs = 0; this.idxLast = null;   // tartományon kívüli tömbindexek száma, az utolsó { ix, lo, hi }
      this.sp = 0; this.sbase = 0;
      this.lBase = 0; this.lTop = 0; this.diBase = 0; this.depth = 0; this.steps = 0;
      this.code = null;
      this.fault = '';
      this.forceMask = { 0: new Uint8Array(64), 1: new Uint8Array(64) };
      this.forceVal = { 0: new Uint8Array(64), 1: new Uint8Array(64) };
      this.clearJobs();
      this.clkUtc = CLOCK_DEFAULT_UTC; this.clkAt = 0; this.clkWritten = false;
      this.tz = TZ_DEFAULT;
      this.irq = []; this.hwEv = []; this.irqHook = null; this.hwImageEdges = true; this.inIrq = false; this.airt = 0; this.irqLost = 0; this.irqRuns = 0;
    }
    // PUT/GET-kérések (0.6.0, a firmware tplc_vm.h VM::Job párja): a GET/PUT doboz REQ élére egy szabad helyet foglal
    // (1 = vár), az átvitel (szimulátor / firmware) kiveszi (2 = úton), és a ciklusok között lezárja (3 = kész, 4 = hiba).
    // A doboz a következő végrehajtáskor veszi át az eredményt (GET: az adatot a helyi területre másolja).
    clearJobs() { this.jobs = new Array(PG_MAX_JOBS).fill(null); }
    jobTake() { for (let i = 0; i < PG_MAX_JOBS; i++) { const j = this.jobs[i]; if (j && j.state === 1) { j.state = 2; return i; } } return -1; }
    jobDone(i, status, data) {
      const j = this.jobs[i];
      if (!j || (j.state !== 1 && j.state !== 2)) return;
      j.status = status & 0xFFFF; j.state = status ? 4 : 3;
      if (!status && data) j.data.set(Array.from(data).slice(0, j.len));
    }
    load(img) {
      const h = readImageHeader(img);
      if (!h) throw new Error('Érvénytelen programkép (régi formátum? fordítsd újra)');
      if (crc32(img, 36) !== h.crc) throw new Error('Programkép CRC hiba');
      this.header = h;
      this.tz = h.tz || TZ_DEFAULT;
      this.trace = new Uint8Array(Math.ceil(Math.max(MAX_TRACE, h.traceCount) / 8));
      this.irqInit(h);
      this.code = img.subarray(h.codeAt, h.codeAt + h.codeLen);
      this.blocks = h.blocks;
      this.dInit = img.slice(h.dInitAt, h.dInitAt + h.dSize);
      this.pins = [];
      for (let i = 0; i < h.pinCount; i++) {
        const o = h.pinsAt + i * 5;
        this.pins.push({ kind: img[o], byte: img[o + 1], bit: img[o + 2], gpio: img[o + 3], flags: img[o + 4] });
      }
      this.initDB();
      this.clearJobs();
      this.fault = '';
    }
    initDB() {
      this.mem[6].fill(0);
      if (this.dInit) this.mem[6].set(this.dInit.subarray(0, Math.min(this.dInit.length, this.mem[6].length)));
    }
    memReset() {
      for (const k of [1, 2, 3, 7]) this.mem[k].fill(0);
      this.clearJobs();
      this.initDB();
      this.trace.fill(0);
    }
    // remanens tartományok mentése / visszaírása (tápkimaradás szimulálása)
    retainSnapshot() {
      const out = [];
      for (const r of (this.header && this.header.retain) || []) { const m = this.mem[r.area]; if (m) out.push(m.slice(r.off, r.off + r.len)); }
      return { sig: this.header && this.header.retainSig, parts: out };
    }
    retainRestore(snap) {
      if (!snap || !this.header || snap.sig !== this.header.retainSig) return false;
      (this.header.retain || []).forEach((r, i) => { const m = this.mem[r.area]; if (m && snap.parts[i]) m.set(snap.parts[i].subarray(0, Math.min(r.len, m.length - r.off)), r.off); });
      return true;
    }
    // újraindítás tápkimaradás után: a nem remanens adatok elvesznek, a remanensek megmaradnak
    powerCycle() {
      const snap = this.retainSnapshot();
      this.memReset();
      this.mem[0].fill(0);
      return this.retainRestore(snap);
    }
    // --- címfeloldás: terület + eltolás -> [puffer, tényleges eltolás] ---
    res(area, off) {
      switch (area) {
        case 0: case 1: case 2: case 3: case 6: return [this.mem[area], off];
        case 7: return [this.mem[7], this.lBase + off];
        case 8: return [this.mem[6], this.diBase + off];
      }
      return [null, 0];
    }
    // --- memória-hozzáférés (big-endian, mint az S7) ---
    getBit(area, off, bit) { const [m, o] = this.res(area, off); if (!m || o >= m.length) return 0; return (m[o] >> bit) & 1; }
    setBit(area, off, bit, v) { const [m, o] = this.res(area, off); if (!m || o >= m.length) return; if (v) m[o] |= 1 << bit; else m[o] &= ~(1 << bit); }
    readRaw(area, off, size) {
      const [m, o] = this.res(area, off);
      if (!m || o + size > m.length) return 0;
      if (size === 1) return m[o];
      if (size === 2) return (m[o] << 8) | m[o + 1];
      return ((m[o] << 24) | (m[o + 1] << 16) | (m[o + 2] << 8) | m[o + 3]) >>> 0;
    }
    writeRaw(area, off, size, v) {
      const [m, o] = this.res(area, off);
      if (!m || o + size > m.length) return;
      if (size === 1) m[o] = v & 0xFF;
      else if (size === 2) { m[o] = (v >> 8) & 0xFF; m[o + 1] = v & 0xFF; }
      else { m[o] = (v >>> 24) & 0xFF; m[o + 1] = (v >>> 16) & 0xFF; m[o + 2] = (v >>> 8) & 0xFF; m[o + 3] = v & 0xFF; }
    }
    isMem(area) { return area <= 3 || area === 6 || area === 7 || area === 8; }
    // String (fw 0.11.0): [0] legnagyobb hossz, [1] tényleges hossz, [2..] karakterek – a területen belül maradva
    sRef(o) {
      if (!o || !this.isMem(o.area)) return null;
      const [m, eo] = this.res(o.area, o.off);
      if (!m || eo + 2 > m.length) return null;
      const max = Math.min(m[eo], m.length - eo - 2);
      return { m, eo, max, len: Math.min(m[eo + 1], max) };
    }
    sRead(o) { const r = this.sRef(o); return r ? Array.from(r.m.subarray(r.eo + 2, r.eo + 2 + r.len)) : null; }
    // írás: a cél legnagyobb hosszára vágva; igaz, ha minden karakter elfért
    sWrite(o, bytes) {
      const r = this.sRef(o);
      if (!r) return false;
      const n = Math.min(bytes.length, r.max);
      for (let i = 0; i < n; i++) r.m[r.eo + 2 + i] = bytes[i];
      r.m[r.eo + 1] = n;
      return n === bytes.length;
    }
    clearSlots() { for (let i = 0; i < IDX_SLOTS; i++) this.slots[i] = { area: AREA.NONE, off: 0, bit: 0, lim: 0 }; }
    // operandus dekódolás a kódból
    decOp(pc) {
      const c = this.code;
      const at = c[pc];
      const area = at >> 4, type = at & 15;
      if (area >= 9 && area < 9 + IDX_SLOTS) { const r = this.slots[area - 9]; return { area: r.area, type, bit: r.bit, off: r.off, lim: r.lim }; }
      if (area === AREA.K) {
        const raw = (c[pc + 1] | (c[pc + 2] << 8) | (c[pc + 3] << 16) | (c[pc + 4] << 24)) >>> 0;
        return { area, type, raw };
      }
      return { area, type, bit: c[pc + 1], off: c[pc + 2] | (c[pc + 3] << 8) };
    }
    rdBool(o) {
      if (o.area === AREA.K) return o.raw ? 1 : 0;
      if (!this.isMem(o.area)) return 0;
      if (o.type === T.BOOL) return this.getBit(o.area, o.off, o.bit);
      return this.readRaw(o.area, o.off, TYPE_SIZE[o.type]) ? 1 : 0;
    }
    wrBool(o, v) {
      if (!this.isMem(o.area)) return;
      if (o.type === T.BOOL) this.setBit(o.area, o.off, o.bit, v);
    }
    // Érték olvasása a kért típusként
    rdVal(o, as) {
      let v, src = o.type;
      if (o.area === AREA.K) {
        if (src === T.REAL) v = bitsToFloat(o.raw);
        else if (src === T.BYTE || src === T.WORD || src === T.DWORD || src === T.USINT || src === T.UINT || src === T.UDINT) v = wrapType(src, o.raw >>> 0);
        else v = wrapType(src, o.raw | 0);
      } else if (!this.isMem(o.area)) return 0;
      else if (src === T.BOOL) v = this.getBit(o.area, o.off, o.bit);
      else if (src === T.LREAL) {
        const [m, eo] = this.res(o.area, o.off);
        v = m && eo + 8 <= m.length ? bytesToDouble(m, eo) : 0;
      } else {
        const raw = this.readRaw(o.area, o.off, TYPE_SIZE[src]);
        if (src === T.REAL) v = bitsToFloat(raw);
        else v = wrapType(src, raw);
      }
      return this.convert(v, src, as);
    }
    convert(v, src, as) {
      if (as === src || !as) return v;
      if (as === T.REAL) return Math.fround(v);
      if (as === T.LREAL) return +v;
      if (src === T.REAL || src === T.LREAL) return wrapType(as, realToIntT(as, v));
      return wrapType(as, v);
    }
    wrVal(o, v, srcType) {
      if (!o || !this.isMem(o.area)) return;
      const dst = o.type;
      const x = this.convert(v, srcType, dst);
      if (dst === T.BOOL) { this.setBit(o.area, o.off, o.bit, x); return; }
      if (dst === T.REAL) this.writeRaw(o.area, o.off, 4, floatToBits(x));
      else if (dst === T.LREAL) { const [m, eo] = this.res(o.area, o.off); if (m && eo + 8 <= m.length) m.set(doubleToBytes(x), eo); }
      else this.writeRaw(o.area, o.off, TYPE_SIZE[dst], x);
    }
    // példánymemória: X (OB/FC) vagy az FB példány-DB-je (0x8000 jelző)
    // példánymemória: 0x8000 = az aktuális FB példány-DB-jében, 0x4000 = abszolút D-cím (látható példány-DB / DB-tag, fw 0.14.0), különben X
    instRef(o) { return o & 0x8000 ? [6, this.diBase + (o & 0x7FFF)] : o & 0x4000 ? [6, o & 0x3FFF] : [3, o]; }
    xr32(o) { const [a, e] = this.instRef(o); return this.readRaw(a, e, 4) | 0; }
    xw32(o, v) { const [a, e] = this.instRef(o); this.writeRaw(a, e, 4, v >>> 0); }
    xrb(o) { const [a, e] = this.instRef(o); return this.readRaw(a, e, 1); }
    xwb(o, v) { const [a, e] = this.instRef(o); this.writeRaw(a, e, 1, v & 0xFF); }

    push(v) { if (this.sp >= 64) throw new Error('Veremtúlcsordulás'); this.stack[this.sp++] = v ? 1 : 0; }
    pop() { if (this.sp <= this.sbase) throw new Error('Veremalulcsordulás'); return this.stack[--this.sp]; }
    top() { if (this.sp <= this.sbase) throw new Error('Üres verem'); return this.stack[this.sp - 1]; }
    setTop(v) { if (this.sp <= this.sbase) throw new Error('Üres verem'); this.stack[this.sp - 1] = v ? 1 : 0; }

    applyForce(area) {
      const fm = this.forceMask[area], fv = this.forceVal[area], m = this.mem[area];
      for (let i = 0; i < 64; i++) if (fm[i]) m[i] = (m[i] & ~fm[i]) | (fv[i] & fm[i]);
    }

    // Egy ciklus végrehajtása. now: ms (uint32); first: első ciklus RUN után (OB100)
    scan(now, first) {
      if (!this.code) return false;
      now = now >>> 0;
      this.applyForce(0);
      this.sp = 0; this.sbase = 0; this.depth = 0; this.steps = 0; this.diBase = 0;
      this.stopReq = false; this.retrig = false;   // STP / RE_TRIGR (0.5.8): a ciklus után olvassa a szimulátor / firmware
      this.clearSlots(); this.idxBad = false; this.idxPrev = false;
      this.firstScan = !!first;
      try {
        const h = this.header;
        this.airt = 0;
        if (first) this.irqStart(now);
        if (first && h.startupIdx !== 0xFFFF) this.runOB(h.startupIdx, now);
        if (this.irq.length) { this.sp = 0; this.sbase = 0; this.lBase = 0; this.lTop = 0; this.diBase = 0; this.depth = 0; this.irqPoll(now); this.irqService(now); this.steps = 0; }
        this.runOB(h.mainIdx, now);
        this.applyForce(1);
        return true;
      } catch (ex) {
        this.fault = ex.message;
        return false;
      }
    }
    runOB(idx, now) {
      const b = this.blocks[idx];
      if (!b) throw new Error('Hiányzó blokk');
      if (b.frame > this.mem[7].length) throw new Error('Elfogyott a lokális memória');
      this.lBase = 0; this.lTop = b.frame; this.diBase = 0;
      this.mem[7].fill(0, 0, b.frame);
      this.sp = 0; this.sbase = 0;
      this.execBlock(b.entry, now);
    }
    // Egy blokk kódjának végrehajtása (END vagy RET-ig)
    execBlock(pc, now) {
      const c = this.code;
      for (;;) {
        if (++this.steps > 200000) throw new Error('Ciklusidő-túllépés (végtelen ciklus?)');
        // megszakítás a ciklus közben (fw 0.13.0): 64 utasításonként a gazda órája szerint (a szimulátorban / firmware-ben)
        if (this.irqHook && !this.inIrq && (this.steps & 63) === 0 && this.irq.length) { const t = this.irqHook() >>> 0; this.irqPoll(t); this.irqService(t); }
        if (pc >= c.length) throw new Error('Programszámláló a kódon kívül');
        const op = c[pc++];
        // hibás tömbindex az utasítás előtti OP_IDX-ekben → a doboz ENO-ja 0 (csak a közvetlenül következő utasításra hat)
        if (op !== OP.IDX) { this.idxPrev = this.idxBad; this.idxBad = false; }
        switch (op) {
          case OP.END: return;
          case OP.PUSH1: this.push(1); break;
          case OP.PUSH0: this.push(0); break;
          case OP.DUP: this.push(this.top()); break;
          case OP.DROP: this.pop(); break;
          case OP.SWAP: { const a = this.pop(), b = this.pop(); this.push(a); this.push(b); break; }
          case OP.AND: { const a = this.pop(); this.setTop(this.top() & a); break; }
          case OP.OR: { const a = this.pop(); this.setTop(this.top() | a); break; }
          case OP.NOT: this.setTop(!this.top()); break;
          case OP.ORU: { const o = this.pop(); const inn = this.pop(); const acc = this.pop(); this.push(acc | o); this.push(inn); break; }
          case OP.CLR: this.sp = this.sbase; break;
          case OP.CT_NO: case OP.CT_NC: {
            const o = this.decOp(pc); pc += 5;
            let v = this.rdBool(o); if (op === OP.CT_NC) v = !v;
            this.setTop(this.top() && v);
            break;
          }
          case OP.CT_P: case OP.CT_N: {
            const o = this.decOp(pc); pc += 5; const m = this.decOp(pc); pc += 5;
            const v = this.rdBool(o), old = this.rdBool(m);
            const edge = op === OP.CT_P ? (v && !old) : (!v && old);
            this.wrBool(m, v);
            this.setTop(this.top() && edge);
            break;
          }
          case OP.COIL: { const o = this.decOp(pc); pc += 5; this.wrBool(o, this.top()); break; }
          case OP.COILN: { const o = this.decOp(pc); pc += 5; this.wrBool(o, !this.top()); break; }
          case OP.SET: { const o = this.decOp(pc); pc += 5; if (this.top()) this.wrBool(o, 1); break; }
          case OP.RST: { const o = this.decOp(pc); pc += 5; if (this.top()) this.wrBool(o, 0); break; }
          case OP.PCOIL: case OP.NCOIL: {
            const o = this.decOp(pc); pc += 5; const m = this.decOp(pc); pc += 5;
            const r = this.top(), old = this.rdBool(m);
            this.wrBool(o, op === OP.PCOIL ? (r && !old) : (!r && old));
            this.wrBool(m, r);
            break;
          }
          case OP.SET_BF: case OP.RESET_BF: {
            const o = this.decOp(pc); pc += 5; const n = c[pc] | (c[pc + 1] << 8); pc += 2;
            if (this.top() && this.isMem(o.area)) {
              let off = o.off, bit = o.bit;
              for (let i = 0; i < n; i++) {
                const [m, eo] = this.res(o.area, off);
                if (!m || eo >= m.length) break;
                this.setBit(o.area, off, bit, op === OP.SET_BF ? 1 : 0);
                if (++bit > 7) { bit = 0; off++; }
              }
            }
            break;
          }
          case OP.TRACE: {
            const id = c[pc] | (c[pc + 1] << 8); pc += 2;
            if (id < this.trace.length * 8) { if (this.top()) this.trace[id >> 3] |= 1 << (id & 7); else this.trace[id >> 3] &= ~(1 << (id & 7)); }
            break;
          }
          case OP.JMP: case OP.JMPN: {
            const t = c[pc] | (c[pc + 1] << 8); pc += 2;
            const r = this.top();
            if ((op === OP.JMP && r) || (op === OP.JMPN && !r)) pc = t;
            break;
          }
          case OP.RET: if (this.top()) return; break;
          case OP.BOX: {
            const id = c[pc], dt = c[pc + 1], dt2 = c[pc + 2], inst = c[pc + 3] | (c[pc + 4] << 8), n = c[pc + 5];
            pc += 6;
            const ops = [];
            for (let i = 0; i < n; i++) { ops.push(this.decOp(pc)); pc += 5; }
            let rpn = null;
            if (id === BOX.CALCULATE.id) { const len = c[pc]; rpn = c.slice(pc + 1, pc + 1 + len); pc += 1 + len; }
            this.execBox(id, dt, dt2, inst, ops, now, rpn);
            break;
          }
          case OP.SYSB: {
            const so = c[pc] | (c[pc + 1] << 8), co = c[pc + 2] | (c[pc + 3] << 8); pc += 4;
            const m = this.mem[2];
            if (so !== 0xFFFF && so < m.length) m[so] = (this.firstScan ? 0x03 : 0) | 0x04;
            if (co !== 0xFFFF && co < m.length) {
              let b = 0;
              for (let i = 0; i < 8; i++) if ((now % CLOCK_PERIODS[i]) < CLOCK_PERIODS[i] / 2) b |= 1 << i;
              m[co] = b;
            }
            break;
          }
          case OP.IDX: {
            const k = c[pc], area = c[pc + 1], off = c[pc + 2] | (c[pc + 3] << 8), bit = c[pc + 4], stride = c[pc + 5];
            const lo = ((c[pc + 6] | (c[pc + 7] << 8)) << 16) >> 16, hi = ((c[pc + 8] | (c[pc + 9] << 8)) << 16) >> 16;
            const ix = this.rdVal(this.decOp(pc + 10), T.DINT);
            pc += 15;
            if (k >= IDX_SLOTS) throw new Error('Hibás tömbindex-rés');
            if (k === 0) this.idxBad = false;
            if (ix < lo || ix > hi) {
              this.slots[k] = { area: AREA.NONE, off: 0, bit: 0, lim: 0 };
              this.idxBad = true; this.idxErrs = (this.idxErrs + 1) >>> 0; this.idxLast = { ix, lo, hi };
              break;
            }
            const bp = off * 8 + bit + (ix - lo) * stride;
            this.slots[k] = { area, off: bp >> 3, bit: bp & 7, lim: hi - ix + 1 };
            break;
          }
          case OP.CALL: {
            const idx = c[pc], inst = c[pc + 1] | (c[pc + 2] << 8), nb = c[pc + 3];
            pc += 4;
            const binds = [];
            for (let i = 0; i < nb; i++) { binds.push({ dir: c[pc], p: this.decOp(pc + 1), a: this.decOp(pc + 6) }); pc += 11; }
            const en = this.pop();
            if (!en) { this.push(0); break; }
            const cb = this.blocks[idx];
            if (!cb) throw new Error('Hiányzó blokk');
            if (++this.depth > MAX_CALL_DEPTH) throw new Error('Túl mély blokkhívás');
            const L = this.mem[7];
            const newL = this.lTop;
            if (newL + cb.frame > L.length) throw new Error('Elfogyott a lokális memória');
            L.fill(0, newL, newL + cb.frame);
            // multipéldány (fw 0.14.0): 0x8000 = a hívó példány-DB-jén belül (FB Static, FB típusú)
            const newDi = inst === 0xFFFF ? 0 : inst & 0x8000 ? this.diBase + (inst & 0x7FFF) : inst;
            const sv = { lBase: this.lBase, diBase: this.diBase, lTop: this.lTop, sbase: this.sbase };
            // bemenetek: a hívó környezetében olvasunk, a hívott környezetébe írunk
            for (const b of binds) {
              if (!(b.dir & 1)) continue;
              const v = this.rdVal(b.a, b.p.type);
              this.lBase = newL; this.diBase = newDi;
              this.wrVal(b.p, v, b.p.type);
              this.lBase = sv.lBase; this.diBase = sv.diBase;
            }
            this.lBase = newL; this.diBase = newDi; this.lTop = newL + cb.frame; this.sbase = this.sp;
            this.execBlock(cb.entry, now);
            const outs = binds.filter((b) => b.dir & 2).map((b) => [b, this.rdVal(b.p, b.p.type)]);
            this.sp = this.sbase;
            this.lBase = sv.lBase; this.diBase = sv.diBase; this.lTop = sv.lTop; this.sbase = sv.sbase;
            for (const [b, v] of outs) this.wrVal(b.a, v, b.p.type);
            this.depth--;
            this.push(1);
            break;
          }
          default: throw new Error('Ismeretlen utasítás: 0x' + op.toString(16));
        }
      }
    }

    // --- Megszakítás-OB-k (fw 0.13.0) – a C++ VM irq* párja, bitre azonosan ---
    irqInit(h) {
      this.irq = (h.irq || []).map((x) => ({ blk: x.blk, kind: x.kind, ob: x.ob, prio: x.prio, cycle: x.cycle, phase: x.phase, cycleUs: x.cycle * 1000, phaseUs: x.phase * 1000,
        next: 0, active: false, due: 0, pend: 0, lost: 0, init: 0, sign: 0, chan: 0, etype: 0, fault: 0, csgOb: 0, csgPrio: 0 }));
      // kiszolgálási sorrend: nagyobb prioritás előbb, azonosnál a kisebb OB-szám
      this.irq.sort((a, b) => b.prio - a.prio || a.ob - b.ob);
      this.hwEv = (h.hwEv || []).map((x) => Object.assign({}, x, { ob0: x.ob, last: 0 }));
      this.inIrq = false; this.airt = 0;
    }
    irqStart(now) {
      for (const e of this.irq) {
        e.pend = 0; e.lost = 0; e.init = 1; e.active = false;
        if (e.kind === 1) { e.cycle = e.cycleUs / 1000 | 0; e.active = e.cycle > 0; e.next = (now + e.phase + e.cycle) >>> 0; }
      }
      for (const v of this.hwEv) { v.ob = v.ob0; v.last = this.getBit(0, v.byte, v.bit); }
    }
    irqFind(kind, ob) { for (const e of this.irq) if (e.kind === kind && e.ob === ob) return e; return null; }
    irqPoll(now) {
      for (const e of this.irq) {
        if (e.kind === 1 && e.active && ((now - e.next) | 0) >= 0) {
          let k = 0;
          while (((now - e.next) | 0) >= 0 && k < 1000) { e.next = (e.next + e.cycle) >>> 0; k++; }
          if (k >= 1000) e.next = (now + e.cycle) >>> 0;
          if (e.pend) e.lost += k; else { e.pend = 1; e.lost += k - 1; }
          if (e.lost > 32767) e.lost = 32767;
        } else if (e.kind === 2 && e.active && ((now - e.due) | 0) >= 0) {
          e.active = false;
          if (e.pend) this.irqLost++; else e.pend = 1;
        }
      }
      if (this.hwImageEdges) for (const v of this.hwEv) {
        const lvl = this.getBit(0, v.byte, v.bit);
        if (lvl !== v.last) { v.last = lvl; if (lvl ? v.edge === 0 : v.edge === 1) this.hwEvent(v.ev); }
      }
    }
    // hardveres esemény (a firmware a lábról, a szimulátor a folyamattükörből)
    hwEvent(id) {
      const v = this.hwEv.find((x) => x.ev === id);
      if (!v || !v.ob) return;
      const e = this.irqFind(3, v.ob);
      if (!e) return;
      if (e.pend) { this.irqLost++; return; }
      e.pend = 1; e.chan = v.byte * 8 + v.bit; e.etype = v.edge;
    }
    // ciklusidő-túllépés: van-e időhiba-OB (OB80) – ha igen, a következő alkalommal lefut
    timeError(ob, prio) {
      const e = this.irq.find((x) => x.kind === 4);
      if (!e) return false;
      e.pend = 1; e.fault = 1; e.csgOb = ob || 1; e.csgPrio = prio || 1;
      return true;
    }
    irqService(now) {
      if (this.inIrq || this.airt > 0) return;
      for (let g = 0; g < 32; g++) {
        let e = null;
        for (const x of this.irq) if (x.pend) { e = x; break; }
        if (!e) return;
        this.runIrq(e, now);
      }
    }
    runIrq(e, now) {
      const b = this.blocks[e.blk];
      if (!b) throw new Error('Hiányzó megszakítás-OB');
      const sv = { sp: this.sp, sbase: this.sbase, lBase: this.lBase, lTop: this.lTop, diBase: this.diBase, depth: this.depth, steps: this.steps, idxBad: this.idxBad, idxPrev: this.idxPrev, airt: this.airt, slots: this.slots.map((x) => Object.assign({}, x)) };
      const base = this.lTop, L = this.mem[7];
      if (base + b.frame > L.length) throw new Error('Elfogyott a lokális memória (megszakítás)');
      this.sbase = this.sp; this.lBase = base; this.lTop = base + b.frame; this.diBase = 0; this.depth = 0; this.steps = 0;
      this.clearSlots(); this.idxBad = false; this.idxPrev = false; this.airt = 0;
      L.fill(0, base, base + b.frame);
      const w16 = (o, v) => { if (o + 1 < b.frame) { L[base + o] = (v >> 8) & 255; L[base + o + 1] = v & 255; } };
      const w8 = (o, v) => { if (o < b.frame) L[base + o] = v & 255; };
      if (e.kind === 1) { w8(0, e.init ? 1 : 0); w16(2, e.lost); }
      else if (e.kind === 2) w16(0, e.sign);
      else if (e.kind === 3) { w16(0, 1); w16(2, 0xFFFF); w8(4, e.chan); w8(5, e.etype); }
      else if (e.kind === 4) { w8(0, e.fault); w16(2, e.csgOb); w16(4, e.csgPrio); }
      e.pend = 0;
      if (e.kind === 1) { e.init = 0; e.lost = 0; }
      this.inIrq = true; this.irqRuns++;
      try { this.execBlock(b.entry, now); }
      finally {
        this.inIrq = false;
        Object.assign(this, { sp: sv.sp, sbase: sv.sbase, lBase: sv.lBase, lTop: sv.lTop, diBase: sv.diBase, depth: sv.depth, steps: sv.steps, idxBad: sv.idxBad, idxPrev: sv.idxPrev, airt: sv.airt });
        this.slots = sv.slots;
      }
    }
    // a ciklusok között (rögzített ciklusidőnél a várakozás alatt): esedékes megszakítások; hamis: hiba
    irqIdle(now) {
      if (!this.code || !this.irq.length) return true;
      this.sp = 0; this.sbase = 0; this.lBase = 0; this.lTop = 0; this.diBase = 0; this.depth = 0; this.steps = 0; this.clearSlots(); this.airt = 0;
      try { this.irqPoll(now >>> 0); this.irqService(now >>> 0); return true; } catch (ex) { this.fault = ex.message; return false; }
    }
    // DPRD_DAT / DPWR_DAT (fw 0.15.0): az eszköz teljes I/O-adata a folyamattükörből / -be. RET_VAL: 0 rendben, 8090 nincs ilyen azonosító,
    // 80B1 rövid RECORD, 80C0 még nem érkezett adat, 80A0 / 80A1 olvasási / írási hozzáférési hiba (az állapotbájtok szerint).
    dpBox(k, ops) {
      const rd = k === 'DPRD_DAT', id = this.rdVal(ops[0], T.UINT), len = this.rdVal(ops[3], T.WORD), loc = ops[2];
      const ret = (code) => { if (ops[1]) this.wrVal(ops[1], code ? code - 0x10000 : 0, T.INT); return code ? 0 : 1; };
      const x = ((this.header && this.header.hwi) || []).find((q) => q.id === id), n = x ? (rd ? x.iLen : x.qLen) : 0;
      if (!n) return ret(0x8090);
      if (len < n || !loc || !this.isMem(loc.area)) return ret(0x80B1);
      const [m, o] = this.res(loc.area, loc.off), io = this.mem[rd ? 0 : 1], off = rd ? x.iOff : x.qOff;
      if (!m || o + n > m.length || off + n > io.length) return ret(0x80B1);
      if (!rd) io.set(m.slice(o, o + n), off);
      let code = 0;
      for (let q = 0; q < 8; q++) if ((rd ? x.rd : x.wr) >> q & 1 && x.st + q < this.mem[0].length) {
        const v = this.mem[0][x.st + q];
        if (v === 0xFF) { if (rd && !code) code = 0x80C0; } else if (v) code = rd ? 0x80A0 : 0x80A1;
      }
      if (rd && !code) m.set(io.slice(off, off + n), o);
      return ret(code);
    }
    irqBox(k, ops, now) {
      const out = (i, v) => { if (ops[i]) this.wrVal(ops[i], v, T.INT); };
      const ret = (i, code) => { out(i, code & 0x8000 ? code - 0x10000 : code); return code & 0x8000 ? 0 : 1; };
      const obn = () => this.rdVal(ops[0], T.INT);
      const used = (i) => !!ops[i] && ops[i].area !== AREA.NONE;
      switch (k) {
        case 'SRT_DINT': {
          const e = this.irqFind(2, obn()); if (!e) return ret(3, 0x8090);
          const t = this.rdVal(ops[1], T.TIME); if (t < 1 || t > 60000) return ret(3, 0x8091);
          e.active = true; e.due = (now + t) >>> 0; e.sign = used(2) ? this.rdVal(ops[2], T.WORD) : 0;
          return ret(3, 0);
        }
        case 'CAN_DINT': { const e = this.irqFind(2, obn()); if (!e) return ret(1, 0x8090); if (!e.active) return ret(1, 0x80A0); e.active = false; return ret(1, 0); }
        case 'QRY_DINT': { const e = this.irqFind(2, obn()); if (ops[2]) this.wrVal(ops[2], e ? 0x10 | (e.active ? 4 : 0) : 0, T.WORD); return ret(1, e ? 0 : 0x8090); }
        case 'SET_CINT': {
          const e = this.irqFind(1, obn()); if (!e) return ret(3, 0x8090);
          const cy = this.rdVal(ops[1], T.UDINT), ph = used(2) ? this.rdVal(ops[2], T.UDINT) : 0;
          if (cy !== 0 && (cy < 1000 || cy > 60000000)) return ret(3, 0x8091);
          if (cy !== 0 && ph >= cy) return ret(3, 0x8092);
          e.cycleUs = cy; e.phaseUs = cy ? ph : 0; e.cycle = Math.floor(cy / 1000); e.phase = Math.floor(e.phaseUs / 1000);
          e.active = e.cycle > 0; e.next = (now + e.phase + e.cycle) >>> 0; e.init = 1; e.lost = 0; e.pend = 0;
          return ret(3, 0);
        }
        case 'QRY_CINT': {
          const e = this.irqFind(1, obn());
          if (ops[2]) this.wrVal(ops[2], e ? e.cycleUs : 0, T.UDINT);
          if (ops[3]) this.wrVal(ops[3], e ? e.phaseUs : 0, T.UDINT);
          if (ops[4]) this.wrVal(ops[4], e ? 0x10 | (e.active ? 4 : 0) : 0, T.WORD);
          return ret(1, e ? 0 : 0x8090);
        }
        case 'ATTACH': case 'DETACH': {
          const ob = obn(), e = this.irqFind(3, ob), ri = k === 'ATTACH' ? 3 : 2;
          if (!e) return ret(ri, 0x8090);
          const evOp = used(1), ev = evOp ? this.rdVal(ops[1], T.DWORD) : 0;
          const v = this.hwEv.find((x) => x.ev === ev);
          if (k === 'ATTACH') {
            if (!v) return ret(ri, 0x8091);
            if (!(used(2) && this.rdVal(ops[2], T.BOOL))) for (const x of this.hwEv) if (x.ob === ob) x.ob = 0;
            v.ob = ob; return ret(ri, 0);
          }
          if (!evOp) { let n = 0; for (const x of this.hwEv) if (x.ob === ob) { x.ob = 0; n++; } return ret(ri, n ? 0 : 1); }
          if (!v) return ret(ri, 0x8091);
          if (v.ob !== ob) return ret(ri, 1);
          v.ob = 0; return ret(ri, 0);
        }
        case 'DIS_AIRT': this.airt = Math.min(255, this.airt + 1); out(0, this.airt); return 1;
        case 'EN_AIRT': if (this.airt > 0) this.airt--; out(0, this.airt); return 1;
      }
      return 0;
    }
    // --- PLC-óra (fw 0.12.0): UTC ms = clkUtc + (now − clkAt); a firmware / szimulátor a setClock-kal állítja ---
    setClock(utc, now) { this.clkUtc = Math.floor(utc); this.clkAt = now >>> 0; }
    clockUtc(now) { return this.clkUtc + (((now >>> 0) - this.clkAt) >>> 0); }
    dtlRead(o) {
      if (!o || !this.isMem(o.area)) return null;
      const [m, eo] = this.res(o.area, o.off);
      return m && eo + 12 <= m.length ? Array.from(m.subarray(eo, eo + 12)) : null;
    }
    dtlWrite(o, b) {
      if (!o || !b || !this.isMem(o.area)) return;
      const [m, eo] = this.res(o.area, o.off);
      if (m && eo + 12 <= m.length) m.set(b, eo);
    }
    // Dátum- és időutasítások (fw 0.12.0) – a C++ VM tmBox párja; visszatérés: ENO
    tmBox(k, dt, dt2, ops, now) {
      const out = ops[ops.length - 1];
      const I32 = (v) => v >= -2147483648 && v <= 2147483647;
      const rdT = (o, t) => this.rdVal(o, t === T.DATE ? T.UINT : t === T.TOD ? T.UDINT : t);
      const wrT = (o, v, t) => this.wrVal(o, v, t === T.DATE ? T.UINT : t === T.TOD ? T.UDINT : t);
      const dtl = (o) => { const b = this.dtlRead(o); if (!b) return null; const r = dtlDecode(b); return typeof r === 'number' ? null : r; };
      const ret = (o, code) => { if (o) this.wrVal(o, code ? code - 0x10000 : 0, T.INT); };
      switch (k) {
        case 'T_CONV': {
          if (dt === DTL_T) {
            const a = dtl(ops[0]); if (!a) return 0;
            if (dt2 === T.DATE) { const d = a.days - DATE_DAYS0; if (d < 0 || d > 65378) return 0; wrT(out, d, T.DATE); return 1; }
            wrT(out, a.ms, T.TOD); return 1;
          }
          const v = rdT(ops[0], dt);
          if (dt2 === DTL_T) { const b = dtlEncode(v + DATE_DAYS0, 0, 0); if (!b) return 0; this.dtlWrite(out, b); return 1; }
          const r = TYPE_RANGE[dt2];
          if (r && (v < r[0] || v > r[1])) return 0;
          wrT(out, v, dt2); return 1;
        }
        case 'T_ADD': case 'T_SUB': {
          const t = this.rdVal(ops[1], T.TIME) * (k === 'T_SUB' ? -1 : 1);
          if (dt === DTL_T) {
            const a = dtl(ops[0]); if (!a) return 0;
            const b = dtlEncode(a.days, a.ms + t, a.ns); if (!b) return 0;
            this.dtlWrite(out, b); return 1;
          }
          if (dt === T.TOD) { wrT(out, imod(rdT(ops[0], T.TOD) + t, DAY_MS), T.TOD); return 1; }
          const r = this.rdVal(ops[0], T.TIME) + t;
          if (!I32(r)) return 0;
          this.wrVal(out, r, T.TIME); return 1;
        }
        case 'T_DIFF': {
          let r;
          if (dt === DTL_T) { const a = dtl(ops[0]), c = dtl(ops[1]); if (!a || !c) return 0; r = (a.days - c.days) * DAY_MS + (a.ms - c.ms); }
          else if (dt === T.DATE) r = (rdT(ops[0], T.DATE) - rdT(ops[1], T.DATE)) * DAY_MS;
          else r = rdT(ops[0], T.TOD) - rdT(ops[1], T.TOD);
          if (!I32(r)) return 0;
          this.wrVal(out, r, T.TIME); return 1;
        }
        case 'T_COMBINE': {
          const d = rdT(ops[0], T.DATE), t = rdT(ops[1], T.TOD);
          if (t >= DAY_MS) return 0;
          const b = dtlEncode(d + DATE_DAYS0, t, 0); if (!b) return 0;
          this.dtlWrite(out, b); return 1;
        }
        case 'RD_SYS_T': case 'RD_LOC_T': {
          let u = this.clockUtc(now);
          if (k === 'RD_LOC_T') u = tzLocal(this.tz, u);
          const b = dtlEncode(idiv(u, DAY_MS), imod(u, DAY_MS), 0);
          if (!b) { ret(ops[0], 0x8080); return 0; }
          this.dtlWrite(ops[1], b); ret(ops[0], 0); return 1;
        }
        case 'WR_SYS_T': case 'WR_LOC_T': {
          const b = this.dtlRead(ops[0]);
          const a = b ? dtlDecode(b) : 1;
          if (typeof a === 'number') { ret(out, 0x8080 + a); return 0; }
          let u = a.days * DAY_MS + a.ms;
          if (k === 'WR_LOC_T') u -= (this.tz.off + (this.tz.dst && ops[1] && this.rdVal(ops[1], T.BOOL) ? this.tz.dstOff : 0)) * 60000;
          if (u < 0) { ret(out, 0x8081); return 0; }
          this.setClock(u, now); this.clkWritten = true;
          ret(out, 0); return 1;
        }
        case 'TIME_TCK': this.wrVal(out, (now >>> 0) & 0x7FFFFFFF, T.TIME); return 1;
      }
      return 0;
    }
    // Szövegutasítások (fw 0.11.0) – a C++ VM strBox-szal bitre azonosan; visszatérés: ENO
    strBox(k, dt, dt2, ops) {
      const I = (o) => { const v = this.rdVal(o, T.INT); return v; };
      const out = ops[ops.length - 1];
      let eno = 1;
      switch (k) {
        case 'S_MOVE': { const a = this.sRead(ops[0]); if (!a) return 0; this.sWrite(out, a); return 1; }
        case 'LEN': { const a = this.sRead(ops[0]); if (!a) return 0; this.wrVal(out, a.length, T.INT); return 1; }
        case 'CONCAT': { const a = this.sRead(ops[0]), c = this.sRead(ops[1]); if (!a || !c) return 0; return this.sWrite(out, a.concat(c)) ? 1 : 0; }
        case 'LEFT': case 'RIGHT': {
          const a = this.sRead(ops[0]); if (!a) return 0;
          let L = I(ops[1]);
          if (L < 0) { this.sWrite(out, []); return 0; }
          if (L > a.length) L = a.length;
          this.sWrite(out, k === 'LEFT' ? a.slice(0, L) : a.slice(a.length - L));
          return 1;
        }
        case 'MID': {
          const a = this.sRead(ops[0]); if (!a) return 0;
          const L = I(ops[1]), P = I(ops[2]);
          if (L < 0 || P < 1 || P > a.length) { this.sWrite(out, []); return 0; }
          this.sWrite(out, a.slice(P - 1, Math.min(a.length, P - 1 + L)));
          return 1;
        }
        case 'FIND': {
          const a = this.sRead(ops[0]), c = this.sRead(ops[1]); if (!a || !c) return 0;
          let pos = 0;
          if (c.length) for (let i = 0; i + c.length <= a.length && !pos; i++) { let q = 0; while (q < c.length && a[i + q] === c[q]) q++; if (q === c.length) pos = i + 1; }
          this.wrVal(out, pos, T.INT);
          return 1;
        }
        case 'DELETE': {
          const a = this.sRead(ops[0]); if (!a) return 0;
          const L = I(ops[1]), P = I(ops[2]);
          if (L < 0 || P < 1) { this.sWrite(out, []); return 0; }
          if (P > a.length) { this.sWrite(out, a); return 1; }
          this.sWrite(out, a.slice(0, P - 1).concat(a.slice(Math.min(a.length, P - 1 + L))));
          return 1;
        }
        case 'INSERT': {
          const a = this.sRead(ops[0]), c = this.sRead(ops[1]); if (!a || !c) return 0;
          const P = I(ops[2]);
          if (P < 0 || P > a.length) { this.sWrite(out, []); return 0; }
          return this.sWrite(out, a.slice(0, P).concat(c, a.slice(P))) ? 1 : 0;
        }
        case 'REPLACE': {
          const a = this.sRead(ops[0]), c = this.sRead(ops[1]); if (!a || !c) return 0;
          const L = I(ops[2]), P = I(ops[3]);
          if (L < 0 || P < 1 || P > a.length + 1) { this.sWrite(out, []); return 0; }
          return this.sWrite(out, a.slice(0, P - 1).concat(c, a.slice(Math.min(a.length, P - 1 + L)))) ? 1 : 0;
        }
        case 'S_CONV': {
          if (dt === T.STRING && dt2 === T.STRING) { const a = this.sRead(ops[0]); if (!a) return 0; this.sWrite(out, a); return 1; }
          if (dt2 === T.STRING) {
            // szám / karakter → szöveg (tizedes, előjel csak negatívnál)
            const v = this.rdVal(ops[0], dt === T.CHAR ? T.USINT : dt);
            const bytes = dt === T.CHAR ? [v & 255] : Array.from(String(v)).map((ch) => ch.charCodeAt(0));
            return this.sWrite(out, bytes) ? 1 : 0;
          }
          // szöveg → szám / karakter: vezető szóközök, előjel, számjegyek az első nem számjegyig
          const a = this.sRead(ops[0]); if (!a) return 0;
          if (dt2 === T.CHAR) { if (!a.length) return 0; this.wrVal(out, a[0], T.USINT); return 1; }
          let i = 0, neg = false, v = 0, nd = 0;
          while (i < a.length && a[i] === 32) i++;
          if (i < a.length && (a[i] === 43 || a[i] === 45)) { neg = a[i] === 45; i++; }
          while (i < a.length && a[i] >= 48 && a[i] <= 57 && nd < 12) { v = v * 10 + (a[i] - 48); i++; nd++; }
          if (!nd) return 0;
          if (neg) v = -v;
          const r = TYPE_RANGE[dt2];
          if (r && (v < r[0] || v > r[1])) return 0;
          this.wrVal(out, v, dt2);
          return eno;
        }
      }
      return 0;
    }
    execBox(id, dt, dt2, inst, ops, now, rpn) {
      const b = BOX_BY_ID[id];
      if (!b) throw new Error('Ismeretlen doboz: ' + id);
      const k = b.key;
      // hibás tömbindex (OP_IDX): a doboz nem hajtódik végre – összehasonlítónál az RLO, egyébként az ENO/kimenet 0
      if (this.idxPrev) { this.setTop(0); return; }
      if (k === 'OK' || k === 'NOT_OK') {
        const v = isFinite(this.rdVal(ops[0], T.REAL));
        this.setTop(this.top() && (k === 'OK' ? v : !v));
        return;
      }
      // Összehasonlítók: áramút ÉS feltétel
      if (b.cmp && dt === DTL_T) {
        // DTL összehasonlítása: év … nanoszekundum (a hét napja nem számít); érvénytelen DTL → hamis
        const x = this.dtlRead(ops[0]), y = this.dtlRead(ops[1]);
        let r = false;
        if (x && y && typeof dtlDecode(x) !== 'number' && typeof dtlDecode(y) !== 'number') {
          let c = 0;
          for (const i of [0, 1, 2, 3, 5, 6, 7, 8, 9, 10, 11]) if (!c) c = x[i] - y[i];
          switch (k) {
            case 'CMP_EQ': r = c === 0; break; case 'CMP_NE': r = c !== 0; break;
            case 'CMP_GE': r = c >= 0; break; case 'CMP_LE': r = c <= 0; break;
            case 'CMP_GT': r = c > 0; break; case 'CMP_LT': r = c < 0; break;
          }
        }
        this.setTop(this.top() && r);
        return;
      }
      if (b.cmp && dt === T.STRING) {
        // szövegek összehasonlítása karakterkódonként (rövidebb előtag a kisebb)
        const x = this.sRead(ops[0]), y = this.sRead(ops[1]);
        let r = false;
        if (x && y) {
          let c = 0;
          for (let i = 0; i < x.length && i < y.length && !c; i++) c = x[i] - y[i];
          if (!c) c = x.length - y.length;
          switch (k) {
            case 'CMP_EQ': r = c === 0; break; case 'CMP_NE': r = c !== 0; break;
            case 'CMP_GE': r = c >= 0; break; case 'CMP_LE': r = c <= 0; break;
            case 'CMP_GT': r = c > 0; break; case 'CMP_LT': r = c < 0; break;
          }
        }
        this.setTop(this.top() && r);
        return;
      }
      if (b.cmp) {
        const a = this.rdVal(ops[0], dt), c2 = this.rdVal(ops[1], dt);
        let r;
        switch (k) {
          case 'CMP_EQ': r = a === c2; break; case 'CMP_NE': r = a !== c2; break;
          case 'CMP_GE': r = a >= c2; break; case 'CMP_LE': r = a <= c2; break;
          case 'CMP_GT': r = a > c2; break; case 'CMP_LT': r = a < c2; break;
        }
        this.setTop(this.top() && r);
        return;
      }
      if (k === 'IN_RANGE' || k === 'OUT_RANGE') {
        const mn = this.rdVal(ops[0], dt), v = this.rdVal(ops[1], dt), mx = this.rdVal(ops[2], dt);
        const inr = v >= mn && v <= mx;
        this.setTop(this.top() && (k === 'IN_RANGE' ? inr : !inr));
        return;
      }
      const en = this.pop();
      switch (k) {
        case 'SR': { // ops: OP, R1
          let q = this.rdBool(ops[0]);
          if (en) q = 1;
          if (this.rdBool(ops[1])) q = 0;
          this.wrBool(ops[0], q); this.push(q); return;
        }
        case 'RS': { // ops: OP, S1 ; flow = R
          let q = this.rdBool(ops[0]);
          if (en) q = 0;
          if (this.rdBool(ops[1])) q = 1;
          this.wrBool(ops[0], q); this.push(q); return;
        }
        case 'R_TRIG': case 'F_TRIG': {
          const old = this.xrb(inst) & 1;
          const q = k === 'R_TRIG' ? (en && !old) : (!en && old);
          this.xwb(inst, (en ? 1 : 0) | (q ? 2 : 0));
          this.push(q); return;
        }
        case 'P_TRIG': case 'N_TRIG': {
          const old = this.rdBool(ops[0]);
          const q = k === 'P_TRIG' ? (en && !old) : (!en && old);
          this.wrBool(ops[0], en);
          this.push(q); return;
        }
        case 'TP': case 'TON': case 'TOF': case 'TONR': {
          // példány: [0] ET, [4] start, [8] base, [12] flags (1=IN előző, 2=Q, 4=fut)
          let et = this.xr32(inst), start = this.xr32(inst + 4) >>> 0, base = this.xr32(inst + 8);
          let fl = this.xrb(inst + 12);
          const prevIn = fl & 1;
          let q = (fl >> 1) & 1, run = (fl >> 2) & 1;
          let opi = 0;
          let reset = 0;
          if (k === 'TONR') reset = this.rdBool(ops[opi++]);
          let pt = this.rdVal(ops[opi++], T.TIME);
          if (pt < 0) pt = 0;
          const etOp = ops[opi++];
          const elapsed = ((now - start) >>> 0);
          if (k === 'TON') {
            if (en) {
              if (!prevIn) { start = now; et = 0; }
              else et = Math.min(elapsed, pt);
              if (et >= pt) et = pt;
              q = et >= pt ? 1 : 0;
            } else { et = 0; q = 0; }
          } else if (k === 'TOF') {
            if (en) { q = 1; et = 0; run = 0; }
            else {
              if (prevIn) { start = now; run = 1; et = 0; }
              else if (run) et = Math.min(elapsed, pt);
              if (run && et >= pt) { et = pt; run = 0; q = 0; }
            }
          } else if (k === 'TP') {
            if (en && !prevIn && !run) { start = now; run = 1; et = 0; }
            if (run) {
              et = Math.min(((now - start) >>> 0), pt);
              if (et >= pt) { et = pt; run = 0; q = 0; }
            }
            if (!run && !en) et = 0;
            q = run ? 1 : 0;
          } else { // TONR
            if (en) {
              if (!prevIn) { start = now; base = et; }
              et = Math.min(base + ((now - start) >>> 0), pt);
            } else if (prevIn) { base = et; }
            if (reset) { et = 0; base = 0; start = now; }
            q = et >= pt ? 1 : 0;
          }
          fl = (en ? 1 : 0) | (q ? 2 : 0) | (run ? 4 : 0);
          this.xw32(inst, et); this.xw32(inst + 4, start); this.xw32(inst + 8, base); this.xwb(inst + 12, fl);
          if (dt2 & 1) this.xw32(inst + 16, pt);   // látható példány (fw 0.14.0): IEC_TIMER.PT
          if (etOp) this.wrVal(etOp, et, T.TIME);
          this.push(q); return;
        }
        case 'CTU': case 'CTD': case 'CTUD': {
          // példány: [0] CV, [4] flags (1=CU előző, 2=CD előző)
          let cv = this.xr32(inst);
          if (dt === T.UDINT) cv >>>= 0;
          let fl = this.xrb(inst + 4);
          const r = TYPE_RANGE[dt] || TYPE_RANGE[T.INT];
          let out;
          if (k === 'CTU') {
            const rs = this.rdBool(ops[0]); const pv = this.rdVal(ops[1], dt);
            if (rs) cv = 0; else if (en && !(fl & 1) && cv < r[1]) cv++;
            out = cv >= pv;
            fl = (fl & ~5) | (en ? 1 : 0) | (out ? 4 : 0);
            this.xw32(inst, cv); this.xwb(inst + 4, fl);
            if (ops[2]) this.wrVal(ops[2], cv, dt);
          } else if (k === 'CTD') {
            const ld = this.rdBool(ops[0]); const pv = this.rdVal(ops[1], dt);
            if (ld) cv = pv; else if (en && !(fl & 2) && cv > r[0]) cv--;
            out = cv <= 0;
            fl = (fl & ~10) | (en ? 2 : 0) | (out ? 8 : 0);
            this.xw32(inst, cv); this.xwb(inst + 4, fl);
            if (ops[2]) this.wrVal(ops[2], cv, dt);
          } else {
            const cd = this.rdBool(ops[0]), rs = this.rdBool(ops[1]), ld = this.rdBool(ops[2]);
            const pv = this.rdVal(ops[3], dt);
            if (rs) cv = 0;
            else if (ld) cv = pv;
            else {
              if (en && !(fl & 1) && cv < r[1]) cv++;
              if (cd && !(fl & 2) && cv > r[0]) cv--;
            }
            out = cv >= pv;
            fl = (en ? 1 : 0) | (cd ? 2 : 0) | (out ? 4 : 0) | (cv <= 0 ? 8 : 0);
            this.xw32(inst, cv); this.xwb(inst + 4, fl);
            if (ops[4]) this.wrBool(ops[4], cv <= 0);
            if (ops[5]) this.wrVal(ops[5], cv, dt);
          }
          this.push(out); return;
        }
        case 'GET': case 'PUT': {
          // ops: ID, terület, DB, eltolás, hossz, helyi kezdőcím, BUSY, ERROR, STATUS; példány: [0] jelzők (bit0 előző REQ, bit1 foglalt), [2..3] STATUS
          const [ia, io] = this.instRef(inst);
          let fl = this.readRaw(ia, io, 1), status = this.readRaw(ia, io + 2, 2);
          let busy = (fl >> 1) & 1, done = 0, err = 0;
          const put = k === 'PUT', len = this.rdVal(ops[4], T.WORD), loc = ops[5];
          const locBuf = () => { if (!loc || !this.isMem(loc.area)) return null; const [m, o] = this.res(loc.area, loc.off); return m && o + len <= m.length ? [m, o] : null; };
          if (busy) {
            const i = this.jobs.findIndex((j) => j && j.ia === ia && j.io === io);
            const j = i >= 0 ? this.jobs[i] : null;
            if (!j) { busy = 0; err = 1; status = 9; }
            else if (j.state === 3) {
              busy = 0; status = 0; done = 1;
              if (!put) { const lb = locBuf(); if (lb) lb[0].set(j.data.subarray(0, len), lb[1]); else { done = 0; err = 1; status = 8; } }
              this.jobs[i] = null;
            } else if (j.state === 4) { busy = 0; err = 1; status = j.status; this.jobs[i] = null; }
          } else if (en && !(fl & 1)) {
            const lb = locBuf();
            if (len < 1 || len > PG_MAX_LEN) { err = 1; status = 6; }
            else if (!lb) { err = 1; status = 8; }
            else {
              const i = this.jobs.findIndex((j) => !j);
              if (i < 0) { err = 1; status = 7; }
              else {
                const j = { ia, io, put, conn: this.rdVal(ops[0], T.WORD), area: this.rdVal(ops[1], T.BYTE), db: this.rdVal(ops[2], T.WORD), off: this.rdVal(ops[3], T.WORD), len, state: 1, status: 0, data: new Uint8Array(PG_MAX_LEN) };
                if (put) j.data.set(lb[0].subarray(lb[1], lb[1] + len));
                this.jobs[i] = j; busy = 1; status = 0;
              }
            }
          }
          fl = (en ? 1 : 0) | (busy ? 2 : 0);
          this.writeRaw(ia, io, 1, fl); this.writeRaw(ia, io + 2, 2, status);
          this.wrBool(ops[6], busy); this.wrBool(ops[7], err); this.wrVal(ops[8], status, T.WORD);
          this.push(done); return;
        }
        case 'GET2': case 'PUT2': {
          // TIA V20 szerinti GET/PUT (fw 0.9.0, a tplc_vm.h B_GET2 párja): ops: ID, ERROR, STATUS, területenként 5 (terület, DB,
          // eltolás, hossz, helyi kezdőcím). A területek egymás után mennek, egy-egy kérésként (ugyanazzal a példánnyal);
          // NDR/DONE az utolsó után. Példány: [0] jelzők (bit0 előző REQ, bit1 foglalt), [1] az aktuális terület, [2..3] belső kód.
          // STATUS: ipari kódok (pgTiaStatus) – 25 folyamatban, 11 új REQ foglalt állapotban; ERROR és STATUS egy ciklusig érvényes.
          const [ia, io] = this.instRef(inst);
          const put = k === 'PUT2', na = Math.max(0, Math.min(4, Math.floor((ops.length - 3) / 5)));
          let fl = this.readRaw(ia, io, 1), ai = this.readRaw(ia, io + 1, 1), code = 0;
          let busy = (fl >> 1) & 1, done = 0, err = 0, warn = 0;
          const A = (q) => ({ area: this.rdVal(ops[3 + q * 5], T.BYTE), db: this.rdVal(ops[4 + q * 5], T.WORD), off: this.rdVal(ops[5 + q * 5], T.WORD), len: this.rdVal(ops[6 + q * 5], T.WORD), loc: ops[7 + q * 5] });
          const locBuf = (a) => { const loc = a.loc; if (!loc || !this.isMem(loc.area)) return null; const [m, o] = this.res(loc.area, loc.off); return m && a.len && o + a.len <= m.length ? [m, o] : null; };
          const issue = (q) => {
            const a = A(q), lb = locBuf(a);
            if (!lb) return 8;
            const i = this.jobs.findIndex((j) => !j);
            if (i < 0) return 7;
            const j = { ia, io, put, conn: this.rdVal(ops[0], T.WORD), area: a.area, db: a.db, off: a.off, len: a.len, state: 1, status: 0, data: new Uint8Array(PG_MAX_LEN) };
            if (put) { if (a.area & 0x80) j.data[0] = this.rdBool(a.loc) ? 1 : 0; else j.data.set(lb[0].subarray(lb[1], lb[1] + a.len)); }   // 0x80: egy bit (fw 0.9.1)
            this.jobs[i] = j; return 0;
          };
          if (busy) {
            const i = this.jobs.findIndex((j) => j && j.ia === ia && j.io === io);
            const j = i >= 0 ? this.jobs[i] : null;
            if (!j) { busy = 0; err = 1; code = 9; }
            else if (j.state === 3) {
              this.jobs[i] = null;
              if (!put) { const a = A(ai), lb = locBuf(a); if (!lb) code = 8; else if (a.area & 0x80) this.wrBool(a.loc, j.data[0] & 1); else lb[0].set(j.data.subarray(0, a.len), lb[1]); }
              if (!code && ai + 1 < na) { ai++; code = issue(ai); }
              else if (!code) { busy = 0; done = 1; }
              if (code) { busy = 0; err = 1; }
            } else if (j.state === 4) { busy = 0; err = 1; code = j.status; this.jobs[i] = null; }
            if (busy && en && !(fl & 1)) warn = 1;
          } else if (en && !(fl & 1)) {
            let tot = 0;
            for (let q = 0; q < na; q++) { const l = A(q).len; if (l < 1) tot = -1e9; tot += l; }
            if (na < 1 || tot < 1 || tot > PG_MAX_LEN) code = 6;
            else { ai = 0; code = issue(0); }
            if (code) err = 1; else busy = 1;
          }
          fl = (en ? 1 : 0) | (busy ? 2 : 0);
          this.writeRaw(ia, io, 1, fl); this.writeRaw(ia, io + 1, 1, ai); this.writeRaw(ia, io + 2, 2, code);
          const status = err ? pgTiaStatus(code) : busy ? (warn ? 11 : 25) : 0;
          this.wrBool(ops[1], err); this.wrVal(ops[2], status, T.WORD);
          this.push(done); return;
        }
        case 'RT': { // időzítő nullázása (-(RT)- tekercs): a teljes példány törlődik
          if (en) for (let i = 0; i < 16; i++) this.xwb(inst + i, 0);
          this.push(en); return;
        }
      }
      // EN/ENO dobozok
      if (!en) { this.push(0); return; }
      let eno = 1;
      const isReal = dt === T.REAL || dt === T.LREAL;
      // a művelet eredményének kerekítése: Real → 32 bites, LReal → marad 64 bites
      const rnd = dt === T.LREAL ? (x) => x : Math.fround;
      const rng = TYPE_RANGE[dt];
      const fitInt = (v) => { if (!isReal && rng && (v < rng[0] || v > rng[1])) eno = 0; return wrapType(dt, v); };
      if (b.str) { this.push(this.strBox(k, dt, dt2, ops)); return; }
      if (b.tm) { this.push(this.tmBox(k, dt, dt2, ops, now)); return; }
      if (b.irq) { this.push(this.irqBox(k, ops, now)); return; }
      if (b.dp) { this.push(this.dpBox(k, ops)); return; }
      switch (k) {
        case 'ADD': case 'SUB': case 'MUL': case 'DIV': case 'MOD': case 'MIN': case 'MAX': {
          // bővíthető (ADD, MUL, MIN, MAX): IN1..INn, OUT – balról jobbra, lépésenként ugyanúgy, mint két bemenetnél
          const ni = ops.length - 1;
          let r = this.rdVal(ops[0], dt);
          for (let q = 1; q < ni; q++) {
            const a = r, bb = this.rdVal(ops[q], dt);
            if (isReal) {
              if (k === 'ADD') r = rnd(a + bb); else if (k === 'SUB') r = rnd(a - bb);
              else if (k === 'MUL') r = rnd(a * bb); else if (k === 'DIV') { r = rnd(a / bb); if (!isFinite(r)) eno = 0; }
              else if (k === 'MIN') r = a < bb ? a : bb; else if (k === 'MAX') r = a > bb ? a : bb; // mint a C++ VM (NaN, ±0 is bitre azonos)
            } else {
              if (k === 'ADD') r = fitInt(a + bb);
              else if (k === 'SUB') r = fitInt(a - bb);
              else if (k === 'MUL') { const exact = a * bb; r = TYPE_SIZE[dt] <= 2 ? fitInt(exact) : (exact < rng[0] || exact > rng[1] ? (eno = 0, wrapType(dt, Math.imul(a, bb))) : exact); }
              else if (k === 'DIV') { if (bb === 0) { eno = 0; r = 0; } else r = fitInt(Math.trunc(a / bb)); }
              else if (k === 'MOD') { if (bb === 0) { eno = 0; r = 0; } else r = wrapType(dt, a % bb); }
              else if (k === 'MIN') r = Math.min(a, bb); else r = Math.max(a, bb);
            }
          }
          this.wrVal(ops[ni], r, dt); break;
        }
        case 'NEG': { const a = this.rdVal(ops[0], dt); this.wrVal(ops[1], isReal ? -a : fitInt(-a), dt); break; }
        case 'ABS': { const a = this.rdVal(ops[0], dt); this.wrVal(ops[1], isReal ? Math.abs(a) : fitInt(Math.abs(a)), dt); break; }
        case 'INC': case 'DEC': { const a = this.rdVal(ops[0], dt); this.wrVal(ops[0], fitInt(k === 'INC' ? a + 1 : a - 1), dt); break; }
        case 'LIMIT': {
          const mn = this.rdVal(ops[0], dt), v = this.rdVal(ops[1], dt), mx = this.rdVal(ops[2], dt);
          if (mn > mx) eno = 0;
          this.wrVal(ops[3], v < mn ? mn : v > mx ? mx : v, dt); break;
        }
        case 'SQR': { const rt = dt === T.LREAL ? T.LREAL : T.REAL; const a = this.rdVal(ops[0], rt); this.wrVal(ops[1], rnd(a * a), rt); break; }
        case 'SQRT': { const rt = dt === T.LREAL ? T.LREAL : T.REAL; const a = this.rdVal(ops[0], rt); if (a < 0) eno = 0; this.wrVal(ops[1], rnd(Math.sqrt(a)), rt); break; }
        case 'MOVE': { const a = this.rdVal(ops[0], dt); for (let q = 1; q < ops.length; q++) this.wrVal(ops[q], a, dt); break; }
        case 'CONV': {
          const a = this.rdVal(ops[0], dt);
          let r;
          const r2 = TYPE_RANGE[dt2];
          if (dt2 === T.REAL) r = Math.fround(a);
          else if (dt2 === T.LREAL) r = a;
          else if (dt === T.REAL || dt === T.LREAL) { // TIA: Real -> egész kerekítéssel
            const iv = roundHalfEven(a);
            if (!isFinite(iv) || iv < r2[0] || iv > r2[1]) eno = 0;
            r = wrapType(dt2, realToIntT(dt2, iv));
          } else {
            if (a < r2[0] || a > r2[1]) eno = 0;
            r = wrapType(dt2, a);
          }
          this.wrVal(ops[1], r, dt2); break;
        }
        case 'ROUND': case 'TRUNC': case 'CEIL': case 'FLOOR': {
          const a = this.rdVal(ops[0], dt === T.LREAL ? T.LREAL : T.REAL);
          let r = k === 'ROUND' ? roundHalfEven(a) : k === 'TRUNC' ? Math.trunc(a) : k === 'CEIL' ? Math.ceil(a) : Math.floor(a);
          if (dt2 === T.REAL || dt2 === T.LREAL) { this.wrVal(ops[1], dt2 === T.REAL ? Math.fround(r) : r, dt2); break; }
          const r2 = TYPE_RANGE[dt2];
          if (!isFinite(r) || r < r2[0] || r > r2[1]) eno = 0;
          this.wrVal(ops[1], wrapType(dt2, realToIntT(dt2, r)), dt2); break;
        }
        case 'NORM_X': {
          const mn = this.rdVal(ops[0], dt), v = this.rdVal(ops[1], dt), mx = this.rdVal(ops[2], dt);
          const fmn = Math.fround(mn), fv = Math.fround(v), fmx = Math.fround(mx);
          const den = Math.fround(fmx - fmn);
          let r = den === 0 ? 0 : Math.fround(Math.fround(fv - fmn) / den);
          if (den === 0) eno = 0;
          this.wrVal(ops[3], r, T.REAL); break;
        }
        case 'SCALE_X': {
          const mn = this.rdVal(ops[0], dt), v = this.rdVal(ops[1], T.REAL), mx = this.rdVal(ops[2], dt);
          const fmn = Math.fround(mn), fmx = Math.fround(mx);
          let r = Math.fround(Math.fround(v * Math.fround(fmx - fmn)) + fmn);
          if (isReal) this.wrVal(ops[3], r, T.REAL);
          else {
            const ri = realToIntT(dt, roundHalfEven(r));
            if (ri < rng[0] || ri > rng[1]) eno = 0;
            this.wrVal(ops[3], wrapType(dt, ri), dt);
          }
          break;
        }
        case 'AND_W': case 'OR_W': case 'XOR_W': {
          const ni = ops.length - 1;
          let r = this.rdVal(ops[0], dt);
          for (let q = 1; q < ni; q++) { const bb = this.rdVal(ops[q], dt); r = wrapType(dt, k === 'AND_W' ? (r & bb) : k === 'OR_W' ? (r | bb) : (r ^ bb)); }
          this.wrVal(ops[ni], wrapType(dt, r), dt); break;
        }
        case 'INV': { const a = this.rdVal(ops[0], dt); this.wrVal(ops[1], wrapType(dt, ~a), dt); break; }
        case 'SHR': case 'SHL': case 'ROR': case 'ROL': {
          const a = this.rdVal(ops[0], dt) >>> 0; let n = this.rdVal(ops[1], T.INT);
          const bits = TYPE_SIZE[dt] * 8;
          let r;
          if (n < 0) n = 0;
          if (k === 'SHR') r = n >= bits ? 0 : a >>> n;
          else if (k === 'SHL') r = n >= bits ? 0 : (a << n) >>> 0;
          else {
            n %= bits;
            const mask = bits === 32 ? 0xFFFFFFFF : (1 << bits) - 1;
            if (n === 0) r = a;
            else if (k === 'ROR') r = ((a >>> n) | (a << (bits - n))) & mask;
            else r = ((a << n) | (a >>> (bits - n))) & mask;
          }
          this.wrVal(ops[2], wrapType(dt, r), dt); break;
        }
        case 'EXP': case 'LN': case 'SIN': case 'COS': case 'TAN': case 'ASIN': case 'ACOS': case 'ATAN': case 'FRAC': {
          const a = this.rdVal(ops[0], T.REAL);
          const r = Math.fround(realFn(k, a));
          if (!isFinite(r)) eno = 0;
          this.wrReal(ops[1], r); break;
        }
        case 'EXPT': {
          const a = this.rdVal(ops[0], T.REAL), x = this.rdVal(ops[1], dt2);
          const r = Math.fround(Math.pow(a, x));
          if (!isFinite(r)) eno = 0;
          this.wrReal(ops[2], r); break;
        }
        case 'CALCULATE': {
          const nin = ops.length; // ops: OUT, IN1..INn, állandók – az RPN az 1.. sorszámukra hivatkozik
          const stk = [];
          let bad = false;
          const fit = (v) => { if (isReal) return Math.fround(v); if (!isFinite(v) || v < rng[0] || v > rng[1]) bad = true; return wrapType(dt, isFinite(v) ? v : 0); };
          for (let i = 0; i < rpn.length; i++) {
            const t = rpn[i];
            if (t < 0x40) { if (t < 1 || t >= nin) throw new Error('Hibás képlet'); stk.push(this.rdVal(ops[t], dt)); continue; }
            const arity = CALC_ARITY[t];
            if (!arity || stk.length < arity || stk.length > 32) throw new Error('Hibás képlet');
            const bb = arity === 2 ? stk.pop() : 0, a = stk.pop();
            let r;
            switch (t) {
              case 0x80: r = fit(a + bb); break;
              case 0x81: r = fit(a - bb); break;
              case 0x82: case 0x91: { const y = t === 0x91 ? a : bb; const ex = a * y;
                r = isReal || TYPE_SIZE[dt] <= 2 ? fit(ex) : (ex < rng[0] || ex > rng[1] ? (bad = true, wrapType(dt, Math.imul(a, y))) : ex); break; }
              case 0x83: if (isReal) r = Math.fround(a / bb); else if (bb === 0) { bad = true; r = 0; } else r = fit(Math.trunc(a / bb)); break;
              case 0x84: if (bb === 0) { bad = true; r = 0; } else r = isReal ? Math.fround(a % bb) : wrapType(dt, a % bb); break;
              case 0x85: r = fit(-a); break;
              case 0x86: r = Math.fround(Math.pow(a, bb)); break;
              case 0x90: r = fit(Math.abs(a)); break;
              case 0x9D: r = Math.min(a, bb); break;
              case 0x9E: r = Math.max(a, bb); break;
              default: { const fn = CALC_FN_BY_CODE[t]; if (!fn) throw new Error('Hibás képlet'); r = Math.fround(realFn(fn, a)); }
            }
            stk.push(r);
          }
          if (stk.length !== 1) throw new Error('Hibás képlet');
          const out = stk[0];
          if (bad || (isReal && !isFinite(out))) eno = 0;
          if (isReal) this.wrReal(ops[0], out); else this.wrVal(ops[0], out, dt);
          break;
        }
        case 'SWAP': {
          const a = this.rdVal(ops[0], dt) >>> 0;
          const r = dt === T.WORD ? (((a & 0xFF) << 8) | ((a >>> 8) & 0xFF)) : (((a & 0xFF) << 24) | ((a & 0xFF00) << 8) | ((a >>> 8) & 0xFF00) | (a >>> 24)) >>> 0;
          this.wrVal(ops[1], r, dt); break;
        }
        case 'MOVE_BLK': case 'UMOVE_BLK': case 'FILL_BLK': case 'UFILL_BLK': {
          const sz = TYPE_SIZE[dt], cnt = this.rdVal(ops[1], T.INT);
          const src = ops[0], dst = ops[2];
          if (cnt <= 0) { if (cnt < 0) eno = 0; break; }
          const nb = cnt * sz;
          // tömbelem: a másolás nem lóghat ki a tömbből (OP_IDX hátralévő elemszáma)
          if ((dst.lim !== undefined && cnt > dst.lim) || ((k === 'MOVE_BLK' || k === 'UMOVE_BLK') && src.lim !== undefined && cnt > src.lim)) { eno = 0; break; }
          const [dm, deo] = this.isMem(dst.area) ? this.res(dst.area, dst.off) : [null, 0];
          if (!dm || deo + nb > dm.length) { eno = 0; break; }
          if (k === 'MOVE_BLK' || k === 'UMOVE_BLK') {
            const [sm, seo] = this.isMem(src.area) ? this.res(src.area, src.off) : [null, 0];
            if (!sm || seo + nb > sm.length) { eno = 0; break; }
            if (sm === dm) dm.copyWithin(deo, seo, seo + nb); else dm.set(sm.subarray(seo, seo + nb), deo);
          } else {
            const v = this.rdVal(src, dt);
            for (let i = 0; i < cnt; i++) this.wrVal({ area: dst.area, type: dt, bit: 0, off: dst.off + i * sz }, v, dt);
          }
          break;
        }
        case 'SEL': { const g = this.rdBool(ops[0]); this.wrVal(ops[3], this.rdVal(ops[g ? 2 : 1], dt), dt); break; }
        case 'MUX': {
          const n = ops.length - 3, kk = this.rdVal(ops[0], T.INT);
          if (kk >= 0 && kk < n) this.wrVal(ops[n + 2], this.rdVal(ops[1 + kk], dt), dt);
          else { eno = 0; if (ops[n + 1].area !== AREA.NONE) this.wrVal(ops[n + 2], this.rdVal(ops[n + 1], dt), dt); }
          break;
        }
        case 'DEMUX': {
          const n = ops.length - 3, kk = this.rdVal(ops[0], T.INT), v = this.rdVal(ops[1], dt);
          if (kk >= 0 && kk < n) this.wrVal(ops[2 + kk], v, dt);
          else { eno = 0; this.wrVal(ops[n + 2], v, dt); }
          break;
        }
        case 'DECO': {
          const bits = TYPE_SIZE[dt] * 8, sh = (this.rdVal(ops[0], T.INT) >>> 0) & (bits - 1);
          this.wrVal(ops[1], (1 << sh) >>> 0, dt); break;
        }
        case 'ENCO': {
          const a = this.rdVal(ops[0], dt) >>> 0;
          let r = 0;
          if (a === 0) eno = 0; else while (!((a >>> r) & 1)) r++;
          this.wrVal(ops[1], r, T.INT); break;
        }
        case 'RE_TRIGR': this.retrig = true; if (this.onRetrig) this.onRetrig(); break;
        case 'STP': this.stopReq = true; break;
        default: throw new Error('Nem támogatott utasítás: ' + k);
      }
      this.push(eno);
    }
    // Real érték írása; a NaN mindig ugyanazzal a bitmintával (0x7FC00000), hogy a JS és a C++ VM bitre egyezzen
    wrReal(o, r) {
      if (!o || !this.isMem(o.area)) return;
      if (r !== r && o.type === T.REAL) this.writeRaw(o.area, o.off, 4, 0x7FC00000);
      else this.wrVal(o, r, T.REAL);
    }
  }
  // CALCULATE: a képletet a fordító fordított lengyel jelölésre (RPN) alakítja; a doboz operandusai után
  // u8 hossz + kódok: < 0x40 = az operandus sorszáma (1..), 0x80.. = művelet / függvény (lásd CALC_OPS)
  const CALC_OPS = { '+': 0x80, '-': 0x81, '*': 0x82, '/': 0x83, MOD: 0x84, NEG: 0x85, '**': 0x86 };
  const CALC_FUNCS = { ABS: 0x90, SQR: 0x91, SQRT: 0x92, EXP: 0x93, LN: 0x94, SIN: 0x95, COS: 0x96, TAN: 0x97, ASIN: 0x98, ACOS: 0x99, ATAN: 0x9A, FRAC: 0x9B, TRUNC: 0x9C, MIN: 0x9D, MAX: 0x9E };
  const CALC_INT_OK = new Set([0x80, 0x81, 0x82, 0x83, 0x84, 0x85, 0x90, 0x91, 0x9D, 0x9E]);
  const CALC_ARITY = {};
  for (const c of Object.values(CALC_OPS).concat(Object.values(CALC_FUNCS))) CALC_ARITY[c] = [0x80, 0x81, 0x82, 0x83, 0x84, 0x86, 0x9D, 0x9E].indexOf(c) >= 0 ? 2 : 1;
  const CALC_FN_BY_CODE = {};
  for (const [nm, c] of Object.entries(CALC_FUNCS)) if (c >= 0x92 && c <= 0x9C) CALC_FN_BY_CODE[c] = nm;
  // Képlet értelmezése: IN1..INn, számok, + - * / MOD **, zárójel, függvények (ABS, SQR, SQRT, EXP, LN, SIN, COS, TAN,
  // ASIN, ACOS, ATAN, FRAC, TRUNC, MIN(a,b), MAX(a,b)). Eredmény: { rpn: [{in}|{num}|{op}], error }
  function parseCalc(expr, nIn, isReal) {
    const src = String(expr == null ? '' : expr);
    const toks = [];
    const re = /\s*(\*\*|[-+*/(),]|\d+(?:\.\d*)?(?:[eE][+-]?\d+)?|\.\d+(?:[eE][+-]?\d+)?|[A-Za-z_][A-Za-z_0-9]*)/y;
    let pos = 0;
    while (pos < src.length) {
      if (/^\s*$/.test(src.slice(pos))) break;
      re.lastIndex = pos;
      const m = re.exec(src);
      if (!m) return { error: `Értelmezhetetlen rész a képletben: "${src.slice(pos).trim().slice(0, 12)}"` };
      toks.push(m[1]); pos = re.lastIndex;
    }
    if (!toks.length) return { error: 'Üres képlet' };
    const out = [];
    let i = 0, err = null;
    const peek = () => toks[i];
    const up = (t) => String(t || '').toUpperCase();
    const fail = (m) => { if (!err) err = m; return false; };
    function add() { if (!mul()) return false; while (peek() === '+' || peek() === '-') { const o = toks[i++]; if (!mul()) return false; out.push({ op: CALC_OPS[o] }); } return true; }
    function mul() { if (!unary()) return false; while (peek() === '*' || peek() === '/' || up(peek()) === 'MOD') { const o = up(toks[i++]); if (!unary()) return false; out.push({ op: CALC_OPS[o] }); } return true; }
    function unary() {
      if (peek() === '-') { i++; if (!unary()) return false; out.push({ op: CALC_OPS.NEG }); return true; }
      if (peek() === '+') { i++; return unary(); }
      return power();
    }
    function power() { if (!primary()) return false; if (peek() === '**') { i++; if (!unary()) return false; out.push({ op: CALC_OPS['**'] }); } return true; }
    function primary() {
      const t = peek();
      if (t === undefined) return fail('A képlet hiányosan ér véget.');
      if (t === '(') { i++; if (!add()) return false; if (peek() !== ')') return fail('Hiányzó záró zárójel.'); i++; return true; }
      if (/^[\d.]/.test(t)) {
        i++;
        if (!isReal && /[.eE]/.test(t)) return fail(`Egész képletben nem lehet tizedes szám (${t}).`);
        const v = Number(t);
        if (!isFinite(v)) return fail(`Érvénytelen szám: ${t}`);
        out.push({ num: v }); return true;
      }
      const u = up(t);
      const im = /^IN(\d+)$/.exec(u);
      if (im) {
        i++;
        const k = parseInt(im[1], 10);
        if (k < 1 || k > nIn) return fail(`Nincs ilyen bemenet: ${t} (IN1..IN${nIn}).`);
        out.push({ in: k }); return true;
      }
      if (CALC_FUNCS[u] !== undefined) {
        i++;
        if (peek() !== '(') return fail(`${u} után zárójel kell.`);
        i++;
        if (!add()) return false;
        const code = CALC_FUNCS[u];
        if (CALC_ARITY[code] === 2) { if (peek() !== ',') return fail(`${u}(a, b): két érték kell.`); i++; if (!add()) return false; }
        if (peek() !== ')') return fail('Hiányzó záró zárójel.');
        i++;
        out.push({ op: code }); return true;
      }
      return fail(`Ismeretlen név a képletben: ${t}`);
    }
    const ok = add();
    if (ok && i < toks.length) fail(`Fölösleges rész a képletben: "${toks[i]}"`);
    if (err) return { error: err };
    if (!isReal) { const bad = out.find((x) => x.op !== undefined && !CALC_INT_OK.has(x.op)); if (bad) return { error: 'Egész típusú képletben csak + - * / MOD, ABS, SQR, MIN, MAX használható (a többihez Real típus kell).' }; }
    // a kiértékelő verem mélysége (legfeljebb 16)
    let d = 0, dmax = 0;
    for (const x of out) { if (x.op !== undefined) d -= CALC_ARITY[x.op] - 1; else d++; dmax = Math.max(dmax, d); }
    if (dmax > 16) return { error: 'Túl bonyolult képlet (a részeredmények száma legfeljebb 16).' };
    if (out.length > 200) return { error: 'Túl hosszú képlet.' };
    return { rpn: out };
  }
  // Real függvények (a C++ VM ugyanígy, double pontossággal számol, majd floatra kerekít)
  function realFn(k, a) {
    switch (k) {
      case 'EXP': return Math.exp(a); case 'LN': return Math.log(a);
      case 'SIN': return Math.sin(a); case 'COS': return Math.cos(a); case 'TAN': return Math.tan(a);
      case 'ASIN': return Math.asin(a); case 'ACOS': return Math.acos(a); case 'ATAN': return Math.atan(a);
      case 'FRAC': return a - Math.trunc(a); case 'SQRT': return Math.sqrt(a); case 'SQR': return a * a; case 'TRUNC': return Math.trunc(a);
    }
    return NaN;
  }
  function roundHalfEven(x) {
    // IEC/TIA ROUND: a .5 esetén a páros felé kerekít (mint a C rintf / nearbyintf)
    if (!isFinite(x)) return x;
    const f = Math.floor(x), d = x - f;
    if (d > 0.5) return f + 1;
    if (d < 0.5) return f;
    return f % 2 === 0 ? f : f + 1;
  }

  // Operandus értékének kiolvasása megfigyeléshez (memóriatükörből)
  function readOperandValue(mem, o, diBase) {
    if (!o || o.kind !== 'mem') return o && o.kind === 'const' ? o.value : null;
    if (o.dyn && o.elemOf) {
      // változó indexű tömbelem: az index pillanatnyi értéke szerinti elem (tartományon kívül: nincs érték)
      const ix = readOperandValue(mem, o.index, diBase);
      const a = o.elemOf;
      if (ix === null || ix < a.arr.lo || ix > a.arr.hi) return null;
      const bp = a.offset * 8 + (a.bit || 0) + (ix - a.arr.lo) * (a.strideBits || arrayStrideBits(a.type));
      o = Object.assign({}, o, { dyn: false, offset: bp >> 3, bit: bp & 7 });
    }
    let m = mem[o.area];
    let off0 = o.offset;
    if (o.area === AREA.DI) { if (diBase === undefined || diBase === null) return null; m = mem[AREA.D]; off0 = diBase + o.offset; }
    if (o.area === AREA.L) return null;
    if (!m) return null;
    o = Object.assign({}, o, { offset: off0 });
    if (o.type === T.BOOL) return (m[o.offset] >> o.bit) & 1;
    if (o.type === T.STRING) {
      // String: a karakterek bájttömbként (a formatValue idézőjelben írja ki)
      if (o.offset + 2 > m.length) return null;
      const max = Math.min(m[o.offset], m.length - o.offset - 2), len = Math.min(m[o.offset + 1], max);
      return Array.from(m.subarray(o.offset + 2, o.offset + 2 + len));
    }
    if (o.type === T.STRUCT) return null;
    const size = TYPE_SIZE[o.type];
    if (o.offset + size > m.length) return null;
    if (o.type === T.LREAL) return bytesToDouble(m, o.offset);
    let raw;
    if (size === 1) raw = m[o.offset];
    else if (size === 2) raw = (m[o.offset] << 8) | m[o.offset + 1];
    else raw = ((m[o.offset] << 24) | (m[o.offset + 1] << 16) | (m[o.offset + 2] << 8) | m[o.offset + 3]) >>> 0;
    if (o.type === T.REAL) return bitsToFloat(raw);
    return wrapType(o.type, raw);
  }
  function formatValue(v, type, fmt) {
    if (v === null || v === undefined) return '';
    if (type === T.STRING || Array.isArray(v)) return formatString(Array.isArray(v) ? v : []);
    if (type === T.BOOL || fmt === 'Bool') return v ? 'TRUE' : 'FALSE';
    if (fmt === 'HEX') {
      const digits = Math.max(2, TYPE_SIZE[type] * 2);
      return '16#' + ((v >>> 0) & (digits === 8 ? 0xFFFFFFFF : (1 << (digits * 4)) - 1)).toString(16).toUpperCase().padStart(digits, '0');
    }
    if (fmt === 'BIN') return '2#' + ((v >>> 0).toString(2).padStart(TYPE_SIZE[type] * 8, '0').replace(/(\d{4})(?=\d)/g, '$1_'));
    if (type === T.TIME || fmt === 'Time') return formatTime(v);
    if (type === T.REAL) return (Number.isInteger(v) ? v.toFixed(1) : String(+v.toPrecision(7))).replace('.', ',');
    if (type === T.LREAL) return (Number.isInteger(v) ? v.toFixed(1) : String(+v.toPrecision(15))).replace('.', ',');
    if (type === T.CHAR) return formatChar(v);
    if (type === T.DATE) return formatDate(v);
    if (type === T.TOD) return formatTod(v);
    return String(v);
  }
  // Érték-szöveg -> nyers érték az operandus típusára (módosításhoz)
  function parseValueFor(text, type) {
    if (type === T.STRING || type === T.STRUCT) return null;
    const o = parseOperand(text, null);
    if (o.error || o.kind !== 'const') return null;
    if (type === T.BOOL) return o.value ? 1 : 0;
    if (type === T.REAL) return Math.fround(o.value);
    if (type === T.LREAL) return o.exact !== undefined ? o.exact : o.value;
    // Char / Date / Time_Of_Day: csak a saját típusú állandó (pl. 'A', D#2024-01-31, TOD#12:00:00) vagy szám
    if ((type === T.CHAR || type === T.DATE || type === T.TOD) && o.type !== type && !(o.type === T.INT || o.type === T.DINT)) return null;
    if (!constFits(type, o.value) && !(isBitString(type) && o.value < 0)) return null;
    return wrapType(type, o.value);
  }
  function encodeValue(type, v) {
    if (type === T.LREAL) return doubleToBytes(+v);
    const size = TYPE_SIZE[type];
    let raw = type === T.REAL ? floatToBits(v) : v >>> 0;
    const out = [];
    for (let i = size - 1; i >= 0; i--) out.push((raw >>> (i * 8)) & 0xFF);
    return out;
  }

  // ------------------------------------------------------------------
  // Soros protokoll (keretezés)
  // ------------------------------------------------------------------
  const CMD = {
    INFO: 0x01, STOP: 0x02, RUN: 0x03, MEMRESET: 0x04,
    DL_BEGIN: 0x10, DL_DATA: 0x11, DL_END: 0x12, UPLOAD: 0x13,
    READ: 0x20, WRITE: 0x21, WRITE_BIT: 0x22, FORCE: 0x23, FORCE_CLEAR: 0x24,
    FILE_BEGIN: 0x30, FILE_DATA: 0x31, FILE_END: 0x32, FILE_DEL: 0x33, FILE_READ: 0x34,   // fw 0.8.0: visszaolvasás (/proj.sig)
    IP_SET: 0x55,                                                                         // fw 0.8.0: IP-cím / eszköznév kiosztása online
    TIME: 0x56,                                                                           // fw 0.12.0: a PLC órája (olvasás / beállítás)
    PROC: 0x57,                                                                           // fw 0.18.0: szimulált folyamat (a bemeneteket a Táltos Gyár adja), csak USB-n
    NET_SET: 0x40, NET_INFO: 0x41, NET_SCAN: 0x43, DIAG_LOG: 0x50, USERS_SET: 0x42, NET_SIM: 0x4F, IDENT: 0x51,   // fw 0.6.1: LED villogtatása
    TRUST_ADD: 0x52, TRUST_LIST: 0x53, TRUST_DEL: 0x54,   // fw 0.7.0: megbízható gépek (felvenni csak USB-n)
    OTA_BEGIN: 0x60, OTA_DATA: 0x61, OTA_END: 0x62,   // fw 0.6.0: firmware-frissítés (WiFin és USB-n)
  };
  function frame(cmd, payload) {
    const p = payload || [];
    const len = p.length + 1;
    const out = new Uint8Array(4 + len + 2);
    out[0] = 0xA5; out[1] = 0x5A; out[2] = len & 0xFF; out[3] = len >> 8;
    out[4] = cmd; out.set(p, 5);
    const c = crc16(out, 4, 4 + len);
    out[4 + len] = c & 0xFF; out[5 + len] = c >> 8;
    return out;
  }
  class FrameParser {
    constructor(onFrame) { this.buf = []; this.onFrame = onFrame; }
    reset() { this.buf = []; }
    push(bytes) {
      for (const b of bytes) this.buf.push(b);
      for (;;) {
        let i = 0;
        while (i + 1 < this.buf.length && !(this.buf[i] === 0xA5 && this.buf[i + 1] === 0x5A)) i++;
        if (i) this.buf.splice(0, i);
        if (this.buf.length < 4) return;
        const len = this.buf[2] | (this.buf[3] << 8);
        if (len < 1 || len > 4096) { this.buf.splice(0, 2); continue; }
        if (this.buf.length < 4 + len + 2) return;
        const fr = Uint8Array.from(this.buf.slice(0, 4 + len + 2));
        const c = crc16(fr, 4, 4 + len);
        if ((fr[4 + len] | (fr[5 + len] << 8)) !== c) { this.buf.splice(0, 2); continue; }
        this.buf.splice(0, 4 + len + 2);
        this.onFrame(fr[4], fr.subarray(5, 4 + len));
      }
    }
  }

  return {
    CLOCK_PERIODS, SYS_BITS, CLOCK_BITS, versionLess,
    VERSION, AREA, AREA_SIZE, AREA_LETTER, T, TYPE_BY_NAME, TYPE_NAME, TYPE_SIZE, OP, BOX, BOX_BY_ID, CONTACTS, COILS, CATALOG,
    useTypes, structOf, DTL_MEMBERS, isStructTypeText, checkTypes, flatStruct, stringDesc, formatString, parseStringText,
    DTL_T, CLOCK_DEFAULT_UTC, TZ_DEFAULT, daysFromCivil, civilFromDays, dtlDecode, dtlEncode, parseDtlLiteral, formatDtl, tzIsDst, tzLocal, clockCfgOf, checkClockCfg, tConvOk,
    SPACES, isFictive, fictiveOf, SIM_CPU, SIM_MODULES, isVirtual, maxImageOf, syncRack, addModule, growRack, rackProblems, setCpu,
    PROFILES, DEVICE_CATALOG, catalogPlc, cpuOf, catalogOf, hasRs485, hasEth, COMM_LOAD, commLoadOf, singleCore, ethPinsOf, ethOnDevice, extFw, extOffered, isRaw, isMcp, mcpChName, EXT_MODULES, EXT_PINS, ETH_LINES, MCP_LAYOUTS, busPinsOf, extsOf, extPlan, addExt, removeExt, mcpRows, dropRawExts, defaultPins, rtuUsed, catalogPins, pinsOutdated, pfailPinOf, COMM_PAIR, pinRemap, applyPinRemap, createPlc, createSolution, isSolution, toSolution, normalizeSolution, hostNameFor, plcsOf, uniqueDeviceName, checkSolution, TDD_FORMAT, TDD_TYPES, TDD_FUNCS, TDD_CATEGORIES, BUILTIN_TDD, validateTdd, tddRequests, tddIoSize, findTdd, fieldDevicesOf, fieldPointAddrs, fieldStatusAddrs, plcContext, usedIoBytes, assignFieldAddrs, assignScaleAddr, autoScaleAddrs, autoAddrs, freeSysByte, sysTagDefs, setSysTagsOf, isSysTag, scaleAreaFree, programMBytes, crossRefs, assignmentList, fieldScaleOf, fieldScaledPoints, createFieldDevice, fieldDeviceTags, modbusFrameHex, PANEL_MODELS, PANEL_CONNS, panelsOf, panelWdMs, createPanel, panelTags, assignPanelAddr, panelAddrFree, compilePanel, normalizePanelHmi, panelHmiProject, copyHmi, PIN_KIND, AIX_MODES, i2cPinsOf, MB_BAUDS, MB_FORMATS, MB_FUNCS, MB_DEFAULT_PINS, modbusDefaults, mbStatusText, mbIsWrite, INPUT_FILTERS, DEFAULT_FILTER, filterIndex, MAX_TRACE,
    parseTime, formatTime, isBareDuration, parseAddress, parseOperand, parseVarType, arrayTypeText, arrayElemAddr, ARRAY_MAX, splitArrayValues, setArrayValue, buildSymbols, boxOperandPins, boxDefOf, varPinCount, varPinIndex, insertVarPin, removeVarPin, parseCalc, SWITCH_CMPS, TIMER_KINDS, instMember,
    newId, ensureIds, pinSeriesList, logicPins, findParent, findNode, walk, normalize, insertAfter, insertAt, removeNode, wrapParallel, branchBetween, openBranchAt, closeOpenBranch, moveBranchEnd, detachBranchEnd, addRung, linkPoints, netNodes, tapPoint, validTapPoint, repairTaps, makeTap, reIdTree, moveItems, coverItems, removeBranch, cloneTree,
    isOutput, isInlineBox, isLogicLeaf, newNetwork, createProject,
    OB_KINDS, obKindOf, obStartInfo, obCycleOf, obPrioOf, hwEventsOf,
    SYS_INST_NAMES, sysInstSt, sysInstTypeFor, sysInstKind, sysInstFits,
    crc32, crc16, compileProject, readImageHeader, projectSig, compareSig, VM, normalizeProject, layoutVars, layoutIface, IFACE_SECTIONS, ELEM_TYPES, dbAddrText, readOperandValue, formatValue, parseValueFor, encodeValue,
    CMD, frame, FrameParser,
    MB_TCP_PORT, FC_GET, FC_PUT, PG_MAX_LEN, PG_USER_MAX, pgUserMax, PG_MAX_JOBS, PG_MAX_CONNS, MBS_MAX_AREAS, MBS_MAX_WORDS, COMM_KINDS, PG_STATUS, pgStatusText, PG_TIA_STATUS, pgTiaStatus, pgTiaStatusText, mbServerOf, mbLinkOf, normalizeComm, serverAreas, linkRequests, linkSlavesOf, plcById, commWdMs, linkTags, linkIoFree, assignLinkAddrs, serverTags, parsePtr, parseOperandRaw, PTR_UNITS, connIdText, connIdOf, nextConnId, PG_ID_BASE, mbServe, mbServerStatus, simComm,
    ensureHwIds, hwConstName, hwConstsOf, libBlockProblem, libBlockFrom, addLibBlock,
    SWITCH_MODELS, switchesOf, createSwitch, switchProblem, wiredMembers, usesIp, fieldStatusCount, SIM_DEVS, SIM_DEV_BITS, SIM_IO_BITS, SIM_DEV_CAT, simDevice, simDevStep, simDevPdu, mbtLimits,
    ST_DELAYS, ST_STOP, ST_DIAG, ST_REG, ST_WD_MIN, stationOf, stationWdMs, stationPdu, stationPrep, stationNameFor, stationInit, macOf,
    netIfOf, plcIpOf, checkNetIf, maskBits, sameSubnet, ipToInt, intToIp, subnetsOf, subnetById, addSubnet, subnetMembers, freePlcIp, netIfSolErrors, ipReach, IPV4_RE, HOST_RE,
    HMI_SIZES, HMI_FILE, newHmiScreen, normalizeHmi, hmiHasContent, compileHmi, busOf, hmisOf, compileHmiOf, hmiRead, hmiWrite, hmiServe, encodeUsers, encodeNetCfg, WIFI_MODES, netCfgFromMode, wifiModeOf,
  };
});

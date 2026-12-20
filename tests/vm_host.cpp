// PC-s futtató a firmware virtuális gépéhez (keresztellenőrzéshez).
// Fordítás: g++ -O2 -std=c++17 -I firmware/TaltosPLC_Runtime tests/vm_host.cpp -o tests/vm_host
#include <cstdio>
#include <cstdlib>
#include <vector>
#include "tplc_vm.h"

static uint32_t hostClk = 0;
static uint32_t hostHook() { return ++hostClk; }
static void hex(const uint8_t *p, int n) { for (int i = 0; i < n; i++) printf("%02x", p[i]); }

int main(int argc, char **argv) {
  if (argc < 3) { fprintf(stderr, "hasznalat: vm_host image.bin scenario.txt\n"); return 2; }
  FILE *f = fopen(argv[1], "rb"); if (!f) return 3;
  std::vector<uint8_t> img; int c; while ((c = fgetc(f)) != EOF) img.push_back((uint8_t)c); fclose(f);
  tplc::ImageInfo h;
  int e = tplc::parseImage(img.data(), (uint32_t)img.size(), h);
  if (e) { printf("IMAGE_ERR %d\n", e); return 1; }
  static tplc::VM vm;
  vm.setImage(h);
  FILE *s = fopen(argv[2], "r"); if (!s) return 4;
  char cmd[8];
  while (fscanf(s, "%7s", cmd) == 1) {
    if (cmd[0] == 'W') { unsigned a, off, v; if (fscanf(s, "%u %u %u", &a, &off, &v) != 3) return 5; uint16_t sz; uint8_t *p = vm.areaPtr(a, sz); if (p && off < sz) p[off] = (uint8_t)v; }
    else if (cmd[0] == 'H') vm.irqHook = hostHook;
    else if (cmd[0] == 'J') {
      // PUT/GET „visszahurok” (a cross_check.js-sel azonosan): az 1-es kapcsolat a saját memória, a többi ismeretlen
      int i;
      while ((i = vm.jobTake()) >= 0) {
        tplc::Job &j = vm.jobs[i];
        if (j.conn != 1) { vm.jobDone(i, 3); continue; }
        if (j.area & 0x80) {   // egy bit (fw 0.9.1)
          uint8_t a = j.area & 15, bit = (j.area >> 4) & 7; uint16_t bsz; uint8_t *bm = vm.areaPtr(a, bsz);
          if (!bm || !(a <= tplc::A_M || a == tplc::A_D) || j.off >= bsz || (j.put && a != tplc::A_M && a != tplc::A_D)) { vm.jobDone(i, 5); continue; }
          if (j.put) { if (j.data[0] & 1) bm[j.off] |= (uint8_t)(1 << bit); else bm[j.off] &= (uint8_t)~(1 << bit); vm.jobDone(i, 0); }
          else { uint8_t v = (bm[j.off] >> bit) & 1; vm.jobDone(i, 0, &v, 1); }
          continue;
        }
        uint16_t sz; uint8_t *m = vm.areaPtr(j.area, sz);
        if (!m || !(j.area <= tplc::A_M || j.area == tplc::A_D) || (uint32_t)j.off + j.len > sz) { vm.jobDone(i, 5); continue; }
        if (j.put) { if (j.area != tplc::A_M && j.area != tplc::A_D) { vm.jobDone(i, 5); continue; } memcpy(m + j.off, j.data, j.len); vm.jobDone(i, 0); }
        else vm.jobDone(i, 0, m + j.off, j.len);
      }
    }
    else if (cmd[0] == 'S' || cmd[0] == 'R') {
      unsigned long now; if (fscanf(s, "%lu", &now) != 1) return 6;
      hostClk = (uint32_t)now;
      bool ok = vm.scan((uint32_t)now, cmd[0] == 'R');
      printf("Q:"); hex(vm.Q, 8); printf(" M:"); hex(vm.M, 128); printf(" X:"); hex(vm.X, 256); printf(" D:"); hex(vm.D, 2048); printf(" T:"); hex(vm.trace, 32);
      printf(" F:%d S:%d%d\n", ok ? 0 : 1, vm.stopReq ? 1 : 0, vm.retrig ? 1 : 0);
      if (!ok) break;
    }
  }
  return 0;
}

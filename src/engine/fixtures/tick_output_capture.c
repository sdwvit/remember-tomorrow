/* Capture of the native economy phase 5c (modules/economy/tick_output.c, asm 00425df7..0042652d) as a portable JSON fixture.
   Same cases as tests/fn/tick/tick_output_probe.c, but every input and output field is dumped by name. Build and run: gen_tick_output.sh.
   Planet record offsets (tick_output.h): +0xc empire, +0x34 stock[kind] floats, +0x48 food, +0x4c f4c, +0x50 f50, +0x54 f54, +0x58 items, +0x5c f5c, +0x60 f60,
   +0x64 int deficit, +0x98 int i98, +0xac / +0xb0 / +0xb4 floats. Item: +4 type, +0x10 cost list (node: +0 kind, +4 float amt, +8 next), +0x20 next. */
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include "../../../../modules/economy/tick_output.h"
#define F(p, o) (*(float *)((char *)(p) + (o)))
#define W(p, o) (*(int *)((char *)(p) + (o)))
/* stock[kind] is the float at +0x34 + 4*kind and ALIASES other fields: kind 5 = food (+0x48), 6 = f4c, 7 = f50, 8 = f54, 9 = the item list pointer (+0x58), 10 = f5c, 11 = f60, 12 = deficit (+0x64).
   Only kinds 0..4 and 13 are plain stock; they are dumped as stock[0..4] and stock13. */
static char *node(int kind, float amt, char *next) { char *n = calloc(1, 0x20); W(n, 0) = kind; F(n, 4) = amt; *(char **)(n + 8) = next; return n; }
/* items are given as a list of {type, [kind, amt]...}; here the one item type 3 with the probe's cost list, listed in file order (first node first) */
static char *mkplanet(int emp, float f48)
{
    char *p = calloc(1, 0x100), *it = calloc(1, 0x40), *n;
    n = node(13, 1.0f, 0); n = node(8, 2.0f, n); n = node(6, 3.0f, n); n = node(2, 4.0f, n); n = node(-1, 2.5f, n); n = node(5, 100.0f, n);
    W(it, 4) = 3; *(char **)(it + 0x10) = n; *(char **)(p + 0x58) = it;
    W(p, 0xc) = emp; F(p, 0x5c) = 1000.7f; F(p, 0x50) = 10.0f; F(p, 0xac) = 1.5f; F(p, 0xb0) = 2.0f; F(p, 0xb4) = 3.0f; F(p, 0x48) = f48; F(p, 0x54) = 1.0f;
    return p;
}
static void items(char *p)
{
    char *it; int first = 1;
    printf("\"items\":[");
    for (it = *(char **)(p + 0x58); it; it = *(char **)(it + 0x20)) {
        char *n; int f2 = 1;
        printf("%s{\"type\":%d,\"cost\":[", first ? "" : ",", W(it, 4)); first = 0;
        for (n = *(char **)(it + 0x10); n; n = *(char **)(n + 8)) { printf("%s[%d,%.9g]", f2 ? "" : ",", W(n, 0), F(n, 4)); f2 = 0; }
        printf("]}");
    }
    printf("]");
}
static void planet(char *p, int with_items)
{
    int k;
    printf("{\"empire\":%d,\"food\":%.9g,\"f4c\":%.9g,\"f50\":%.9g,\"f54\":%.9g,\"f5c\":%.9g,\"f60\":%.9g,\"deficit\":%d,\"i98\":%d,\"fac\":%.9g,\"fb0\":%.9g,\"fb4\":%.9g,\"stock13\":%.9g,\"stock\":[",
           W(p, 0xc), F(p, 0x48), F(p, 0x4c), F(p, 0x50), F(p, 0x54), F(p, 0x5c), F(p, 0x60), W(p, 0x64), W(p, 0x98), F(p, 0xac), F(p, 0xb0), F(p, 0xb4), F(p, 0x34 + 52));
    for (k = 0; k < 5; k++) printf("%s%.9g", k ? "," : "", F(p, 0x34 + 4 * k));
    printf("]");
    if (with_items) { printf(","); items(p); }
    printf("}");
}
static void arr_f(const char *name, const float *a, int n) { int i; printf("\"%s\":[", name); for (i = 0; i < n; i++) printf("%s%.9g", i ? "," : "", a[i]); printf("]"); }

int main(void)
{
    /* ---- A. planet output: two planets, one item (type 3), shared empire tables; one command per planet, planets in order ---- */
    {
        int lo_idx[48] = {0}, hi_idx[48] = {0}; float lo_val[0x6c * 2] = {0}, hi_val[0x6c * 2] = {0}, prod_b[100] = {0}, scale = 2.0f; struct TickProvision prov[9];
        struct TickOutTables t = { lo_idx, lo_val, hi_idx, hi_val, prod_b, prov, &scale };
        char *pl[2], *pb[2]; int i, local = 1;
        memset(prov, 0, sizeof prov); prov[1].total = 7; prov[2].total = 1; lo_val[3] = 50.0f;
        pl[0] = mkplanet(1, 400.0f); pl[1] = mkplanet(2, 2000.0f); W(pl[1], 0x98) = 100;
        pb[0] = mkplanet(1, 400.0f); pb[1] = mkplanet(2, 2000.0f); W(pb[1], 0x98) = 100;
        printf("{\"planetOutput\":{\"tables\":{\"lo_val\":{\"3\":50},\"scale\":2,\"localEmpire\":%d,\"provTotal\":{\"1\":7,\"2\":1},\"prodB\":{}},\"planets\":[", local);
        for (i = 0; i < 2; i++) { if (i) printf(","); planet(pl[i], 1); }
        printf("],\"steps\":[");
        for (i = 0; i < 2; i++) {      /* stepwise: planet i alone, then the shared tables */
            tick_planet_output(&t, &pl[i], 1, local);
            printf("%s{\"planet\":%d,\"after\":", i ? "," : "", i); planet(pl[i], 0);
            printf(",\"provTotal\":[%d,%d,%d],\"prodB\":{\"e1k2\":%.9g,\"e2k2\":%.9g,\"e1k5\":%.9g,\"e2k5\":%.9g,\"e1k0\":%.9g,\"e1k1\":%.9g,\"e1k3\":%.9g,\"e1k4\":%.9g}}",
                   prov[0].total, prov[1].total, prov[2].total, prod_b[1 * 9 + 2], prod_b[2 * 9 + 2], prod_b[1 * 9 + 5], prod_b[2 * 9 + 5], prod_b[9], prod_b[10], prod_b[12], prod_b[13]);
        }
        printf("]}");
        { /* check: the batch call over both planets gives the same record */
            int lo2[48] = {0}, hi2[48] = {0}; float lov[0x6c * 2] = {0}, hiv[0x6c * 2] = {0}, pbb[100] = {0}, sc = 2.0f; struct TickProvision pv[9]; struct TickOutTables t2 = { lo2, lov, hi2, hiv, pbb, pv, &sc };
            memset(pv, 0, sizeof pv); pv[1].total = 7; pv[2].total = 1; lov[3] = 50.0f;
            tick_planet_output(&t2, pb, 2, local);
            for (i = 0; i < 2; i++) if (memcmp((char *)pl[i] + 0x34, (char *)pb[i] + 0x34, 0x24) || memcmp((char *)pl[i] + 0x5c, (char *)pb[i] + 0x5c, 0x14)) { fprintf(stderr, "stepwise != batch (planet %d)\n", i); return 1; }
        }
    }
    /* ---- B. food balance: 4 planets, 3 scenarios ---- */
    {
        float f48s[2][4] = {{0, 50, 300, 999}, {0, 50, 60, 999}}, f5cs[3] = {1500.0f, 1500.0f, 1005.0f}; int sc, k;
        printf(",\"foodBalance\":[");
        for (sc = 0; sc < 3; sc++) {
            char *q[4];
            for (k = 0; k < 4; k++) {
                char *it = calloc(1, 0x40); q[k] = calloc(1, 0x100); W(it, 4) = 5; *(char **)(q[k] + 0x58) = it;
                W(q[k], 0xc) = k == 3 ? 2 : 1; F(q[k], 0x48) = sc == 2 ? 0.0f : f48s[sc][k]; F(q[k], 0x50) = 40.0f; F(q[k], 0x5c) = k == 0 ? f5cs[sc] : 10.0f;
            }
            W(q[0], 0x64) = 100;
            printf("%s{\"name\":\"bal%d\",\"before\":[", sc ? "," : "", sc);
            for (k = 0; k < 4; k++) { if (k) printf(","); planet(q[k], 1); }
            tick_food_balance(q, 4);
            printf("],\"after\":[");
            for (k = 0; k < 4; k++) { if (k) printf(","); planet(q[k], 0); }
            printf("]}");
        }
        printf("]");
    }
    /* ---- C. count_positive ---- */
    {
        float rows[81]; int counts[9];
        memset(rows, 0, sizeof rows); rows[0] = 1; rows[3] = -2; rows[8] = 0.5f; rows[9 * 4 + 4] = 3; rows[80] = 1e-30f;
        tick_count_positive(rows, counts);
        printf(",\"countPositive\":{"); arr_f("rows", rows, 81); printf(",\"counts\":[%d,%d,%d,%d,%d,%d,%d,%d,%d]}", counts[0], counts[1], counts[2], counts[3], counts[4], counts[5], counts[6], counts[7], counts[8]);
    }
    /* ---- D. stock pay ---- */
    {
        int sc, k;
        printf(",\"stockPay\":[");
        for (sc = 0; sc < 2; sc++) {
            float rows[81], pb[81]; int counts[9]; char *pl, **ps = &pl;
            memset(rows, 0, sizeof rows); memset(pb, 0, sizeof pb); memset(counts, 0, sizeof counts);
            pl = calloc(1, 0x100); W(pl, 0xc) = 1; counts[1] = 3;
            if (sc == 0) { rows[9] = 10; rows[11] = 30; F(pl, 0x34) = 20; F(pl, 0x34 + 8) = 5; } else { rows[9] = 30; rows[11] = 20; pb[9] = 4; F(pl, 0x34) = 40; F(pl, 0x34 + 8) = 5; }
            printf("%s{\"name\":\"pay%d\",\"localEmpire\":%d,\"difficulty\":%d,\"planet\":", sc ? "," : "", sc, sc == 0 ? 1 : 0, sc == 0 ? 2 : 3); planet(pl, 0);
            printf(","); arr_f("rowsBefore", rows + 9, 9); printf(","); arr_f("prodBBefore", pb + 9, 9); printf(",\"countsBefore\":%d", counts[1]);
            tick_stock_pay(rows, pb, ps, 1, counts, sc == 0 ? 1 : 0, sc == 0 ? 2 : 3);
            printf(",\"planetAfter\":"); planet(pl, 0); printf(","); arr_f("rowsAfter", rows + 9, 9); printf(",\"countsAfter\":%d}", counts[1]);
            (void)k;
        }
        printf("]}\n");
    }
    return 0;
}

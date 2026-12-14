/* Oracle for the KING.SCN economy pass: runs the native C tick_planet_output (modules/economy/tick_output.c, gcc -m32 host build) on the planets of
   data/economy_base.json + fixtures/king_start.json, one planet at a time in native index order, and prints after each step the 0xb8 record (hex), the provision totals and prod_b.
   Input (stdin, text, written by gen_king_tick_output.sh): "<localEmpire> <tableBase>\n<table image hex>\n<n>\n" then per planet:
   "<rec hex>\n<nitems>\n" and per item "<type> <ncosts> <kind> <amt> ...\n". */
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include "../../../../modules/economy/tick_output.h"
static unsigned char *unhex(const char *s, int n) { unsigned char *b = malloc(n); int i; for (i = 0; i < n; i++) { unsigned v; sscanf(s + 2 * i, "%2x", &v); b[i] = v; } return b; }
static char *rd(void) { static char buf[1 << 20]; if (!fgets(buf, sizeof buf, stdin)) exit(2); buf[strcspn(buf, "\n")] = 0; return buf; }
int main(void)
{
    int local, n, i, k; unsigned base; char *line; unsigned char *img; int imglen;
    sscanf(rd(), "%d %u", &local, &base);
    line = rd(); imglen = strlen(line) / 2; img = unhex(line, imglen);
    #define AT(a) (img + ((a) - base))
    struct TickProvision prov[9]; memset(prov, 0, sizeof prov);
    struct TickOutTables t = { (int *)AT(0x509b90), (float *)AT(0x509fa0), (int *)AT(0x5099d4), (float *)AT(0x509de4), (float *)AT(0x50abd0), prov, (float *)AT(0x50aaa4) };
    sscanf(rd(), "%d", &n);
    char **pl = malloc(n * sizeof *pl);
    for (i = 0; i < n; i++) {
        int ni; char *p = calloc(1, 0x100); unsigned char *rec = unhex(rd(), 0xb8); memcpy(p, rec, 0xb8);
        *(char **)(p + 0x58) = 0;
        sscanf(rd(), "%d", &ni);
        char *prev = 0;
        for (k = 0; k < ni; k++) {
            char *it = calloc(1, 0x40), *tok; int type, nc, c;
            tok = rd(); sscanf(tok, "%d %d%n", &type, &nc, &c); tok += c;
            *(int *)(it + 4) = type;
            char *head = 0, *tail = 0;
            for (int j = 0; j < nc; j++) {
                int kind; float amt; sscanf(tok, "%d %f%n", &kind, &amt, &c); tok += c;
                char *nd = calloc(1, 0x20); *(int *)nd = kind; *(float *)(nd + 4) = amt;
                if (tail) *(char **)(tail + 8) = nd; else head = nd;
                tail = nd;
            }
            *(char **)(it + 0x10) = head;
            if (prev) *(char **)(prev + 0x20) = it; else *(char **)(p + 0x58) = it;
            prev = it;
        }
        pl[i] = p;
    }
    printf("{\"steps\":[");
    for (i = 0; i < n; i++) {
        tick_planet_output(&t, &pl[i], 1, local);
        printf("%s{\"rec\":\"", i ? "," : "");
        for (k = 0; k < 0xb8; k++) { if (k >= 0x58 && k < 0x5c) printf("00"); else printf("%02x", (unsigned char)pl[i][k]); }
        printf("\",\"prov\":[");
        for (k = 0; k < 9; k++) printf("%s%d", k ? "," : "", prov[k].total);
        printf("],\"prodB\":[");
        for (k = 0; k < 81; k++) printf("%s%.9g", k ? "," : "", ((float *)AT(0x50abd0))[k]);
        printf("]}");
    }
    printf("]}\n");
    return 0;
}

// The spin strips of public/research/tech (tools/assets/web_techpics.py): a tech may show another tech's strip.
// Aluminium and reinforced steel armour have no strip of their own and reuse the steel armour one.
export const PIC_OF: Record<string, string> = {
  SCSATBAY: "SCCOLONY",
  SCAALU: "SCASTEE",
  SCASTEE2: "SCASTEE",
  SCWANT1: "SCWANT", // heavy cannons share the picture (same movie) of the light one
  SCLNTR1: "SCLNTR",
};
export const picOf = (tech: string) => PIC_OF[tech] ?? tech;
export type TechPics = Record<string, { w: number; h: number; frames: number }>;

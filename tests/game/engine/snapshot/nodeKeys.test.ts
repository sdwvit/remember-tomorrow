import { describe, expect, it } from "vitest";
import { parseRtqText } from "../../../../src/game/engine/ai/vm/rtqtext";
import { readScriptText } from "../../../../src/game/engine/ai/vm/scriptFile";
import { scriptNodeKeys } from "../../../../src/game/engine/snapshot/state";

describe("scriptNodeKeys", () => {
  it("an edit inside one rule keeps the keys of the nodes of every other rule", () => {
    const text = readScriptText();
    const target = "      return designStat(iT, i38);";
    const base = text.includes(target) ? text : text.replace(/      iT = designStat\(iT, i38\);\n[\s\S]*?      return iT;/, target);
    expect(base).toContain(target);
    const edited = base.replace(target, "      iT = designStat(iT, i38);\n      if (iT < 10) {\n        iT = 10;\n      } else { }\n      return iT;");
    const [a, b] = [parseRtqText(base), parseRtqText(edited)];
    const ka = scriptNodeKeys(a);
    const kb = scriptNodeKeys(b);
    const rule = a.phrases.findIndex((p, id) => p && b.phrases[id] && JSON.stringify(p) !== JSON.stringify(b.phrases[id]));
    expect(rule).toBeGreaterThanOrEqual(0);
    a.phrases.forEach((p, id) => {
      if (!p || id === rule) {
        return;
      }
      const q = b.phrases[id];
      expect(ka.get(p)).toBe(kb.get(q));
      expect(ka.get(p.children[0])).toBe(kb.get(q.children[0]));
    });
    expect(new Set(ka.values()).size).toBe(ka.size);
  });
});

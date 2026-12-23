// Loads the AI script text (public/script/rtq.rtq, written by tools/rtq-pseudo.mts) and hands it to the engine's script host.
import { installScriptData, scriptDataInstalled } from "../game/engine/ai/vmhost";
import { parseRtqText } from "../game/engine/ai/vm/rtqtext";
import { Kind } from "../game/engine/ai/vm/kinds";
import { assetUrl } from "../resources/assetUrl";

const text = async (url: string): Promise<string | null> => {
  const r = await fetch(url);
  return r.ok ? r.text() : null;
};

/** Once per page; without the file the AI runs without scripts (unanswered statements, native defaults). */
export async function loadScriptData(): Promise<void> {
  if (scriptDataInstalled()) {
    return;
  }
  const script = await text(assetUrl("/script/rtq.rtq"));
  if (!script) {
    return;
  }
  try {
    if (!parseRtqText(script).tops.some((t) => t.node.type === Kind.classBlock)) {
      return;
    }
  } catch {
    return;
  } // a server answering with something else than the script (a fallback page) must not break the game
  installScriptData({ text: script });
}

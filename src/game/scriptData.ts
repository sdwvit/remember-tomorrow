// Loads the compiled AI scripts (public/script, written by tools/assets/script_data.py) and hands them to the engine's script host.
import { installScriptData, scriptDataInstalled } from "../engine/ai/vmhost";
import { parseRtqGen } from "../engine/ai/vm/rtqgen";
import { assetUrl } from "../assetUrl";

const bytes = async (url: string): Promise<Uint8Array | null> => {
  const r = await fetch(url);
  return r.ok ? new Uint8Array(await r.arrayBuffer()) : null;
};

/** Once per page; without the files the AI runs without scripts (unanswered statements, native defaults). */
export async function loadScriptData(): Promise<void> {
  if (scriptDataInstalled()) return;
  const [gen, pht] = await Promise.all([bytes(assetUrl("/script/rtq.gen")), bytes(assetUrl("/script/rtq.pht"))]);
  if (!gen || !pht) return;
  try { parseRtqGen(gen, pht); } catch { return; } // a server answering with something else than the script files (a fallback page) must not break the game
  installScriptData({ gen, pht });
}

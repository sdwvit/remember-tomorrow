// Fixes of mistakes in the shipped script data (rtq.gen), applied to the parsed tree. Each one is marked NATIVE BUG FIXED.
import { Kind } from "./kinds";
import type { ScriptNode } from "./rtqgen";

const callsMethod = (node: ScriptNode, name: string): boolean =>
  (node.type === Kind.call && node.text === name) ||
  node.children.some((c) => callsMethod(c, name));

/**
 * NATIVE BUG FIXED: rtq.gen, the resource loan dialog (DecideOnResourceLoanDialog) tests `requested amount > GetResCount` to decide whether the partner can lend. The loan was
 * offered only when the player asked for MORE than the partner has (and withdrew what it could, the shortfall lost) and refused with "we do not have such large reserves" otherwise.
 * The sibling dialogs write the check as `not (GetResCount < amount)`; the loan check now reads the same way.
 * Returns how many comparisons were rewritten (the shipped script has exactly one).
 */
export function fixLoanReserveCheck(root: ScriptNode): number {
  let fixed = 0;
  const visit = (node: ScriptNode): void => {
    if (
      node.type === Kind.greaterThan &&
      node.children.length === 2 &&
      node.children[0].type === Kind.intVar &&
      callsMethod(node.children[1], "GetResCount")
    ) {
      const [amount, reserves] = node.children;
      node.type = Kind.not;
      node.children = [
        { type: Kind.lessThan, value: 0, children: [reserves, amount] },
      ];
      fixed++;
      return;
    }
    node.children.forEach(visit);
  };
  visit(root);
  return fixed;
}

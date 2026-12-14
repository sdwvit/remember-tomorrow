import fs from "fs";

import { decode } from "windows-1251";
const techAllFile = fs.readFileSync("TECH.ALL");
const unquote = (s) => s.trim().replace(/"/g, "");
const removeComments = (d) => d.replace(/\/\/.+/g, "").replace(/\[END]/, "");
const { entries, assign, fromEntries, values } = Object;
const FOR_CSV = false;
const baseTechs = [
  "Физика",
  "Биология",
  "Химия",
  "Математика",
  "Миниатюризация",
  "Термоядерный синтез",
  "Автоматизация",
  "Области стабильности",
  "Элементарные частицы",
  "Плазменные сплавы",
  "Теория поля",
  "Антиматерия",
  "Сверхпроводники",
  "Подпространство",
  "Быстрые вычисления",
  "Холодная плазма",
  "Биологические сплавы",
  "Силовые поля",
  "Синтез бактерий",
  "Антигравитация",
];
/**
 * @param {Record<string, string>} dependencies
 * @returns {[number, Record<string, number>]}
 */
function parseDependencies(dependencies) {
  let totalPoints = 0;
  const reduced = entries(dependencies).reduce((mem, [k, v]) => {
    const points = parseInt(v);
    if (!points) {
      return mem;
    }
    totalPoints += points;
    return assign(mem, { [k]: points });
  }, {});
  if (totalPoints) {
    return [totalPoints, reduced];
  }
  return [totalPoints, null];
}
/**
 * "SCANG3"
 *   Info "Антигравитационный ангар"
 *   Movie "ANG3"
 *   Parents 1
 *     "ANTIGRAV" 1399
 * @param {string} entry
 * @returns {[string, { Info: string, dependencies?: Record<string, number> }]}
 */
function parseEntry(entry) {
  const [first, ...rest] = entry.split("\n");
  const key = unquote(first);
  const { Info, Movie, Parents, ...dependencies } = fromEntries(
    rest
      .map((l) => l.trim().split(" "))
      .map(([k, ...v]) => [k, v.join(" ")].map(unquote))
  );
  const value = { Info };
  const [totalPoints, parsedDependencies] = parseDependencies(dependencies);
  if (parsedDependencies) {
    value.dependencies = parsedDependencies;
    value.totalPoints = totalPoints;
  }
  return [key, value];
}

/**
 * @param {string} longLine
 * @returns {string[]}
 */
function getEntries(longLine) {
  return longLine
    .split("[TECHNOLOGY]")
    .map((e) => e.trim())
    .filter((e) => e);
}

/**
 * @param {Record<string, { Info: string }>} techs
 * @param {Record<string, number>} dependencies
 * @returns {Record<string, number>}
 */
function replaceKeyWithInfo(techs, dependencies) {
  return fromEntries(entries(dependencies).map(([k, v]) => [techs[k].Info, v]));
}

/**
 * @param {Record<string, number>} mem
 * @param {string} c
 * @param {number} p
 * @returns {Record<string, number>}
 */
function pickHigherDependencyReducer(mem, [c, p]) {
  return assign(mem, { [c]: Math.max(p, mem[c] || 0) });
}

/**
 * @param {string} techCode
 * @param {number} points
 * @returns {Record<string, number>}
 */
function mergeDeepDependencies(techCode, points) {
  return entries(techsObj[techCode].dependencies || {}).reduce(
    pickHigherDependencyReducer,
    { [techCode]: points }
  );
}

/**
 * @param {Record<string, number>} dependencies
 * @returns {Record<string, number>}
 */
function expandDependencies(dependencies) {
  return fromEntries(
    entries(
      entries(dependencies).reduce((mem, [techCode, value]) => {
        const mergedDeps = mergeDeepDependencies(techCode, value);
        return assign(
          mem,
          FOR_CSV ? fromEntries(baseTechs.map((t) => [t, 0])) : {},
          replaceKeyWithInfo(techsObj, mergedDeps)
        );
      }, {})
    ).sort(([c1, v1], [c2, v2]) => v1 - v2)
  );
}

/**
 * @param {Record<string, Record<string, number>>} mem
 * @param {string} Info
 * @param {Record<string, number>} dependencies
 * @returns {Record<string, Record<string, number>>}
 */
function nestedTechsObjReducer(mem, { Info, dependencies = {} }) {
  return assign(mem, { [Info]: expandDependencies(dependencies) });
}

/**
 * @param {Record<string, number>} dependencies
 * @returns number
 */
function getTotalDependenciesValue(dependencies) {
  return values(dependencies).reduce((s, p) => s + p, 0);
}

/**
 * @param {[string, Record<string, number>]} t1
 * @param {[string, Record<string, number>]} t2
 * @returns number
 */
function techsSorter(t1, t2) {
  const totalT1 = getTotalDependenciesValue(t1[1]);
  const totalT2 = getTotalDependenciesValue(t2[1]);
  if (totalT1 > totalT2) {
    return 1;
  }
  if (totalT1 < totalT2) {
    return -1;
  }
  return 0;
}

const decoded = decode(techAllFile);
const noComments = removeComments(decoded);
const stringEntries = getEntries(noComments);
const techsObj = fromEntries(stringEntries.map(parseEntry));
const nestedTechsObj = values(techsObj).reduce(nestedTechsObjReducer, {});
const sortedTechsObj = fromEntries(entries(nestedTechsObj).sort(techsSorter));
const transposedTable = values(sortedTechsObj)
  .map((v) => values(v).join(","))
  .join("\n");

fs.writeFileSync("TECH.ALL.json", JSON.stringify(sortedTechsObj, null, 2));
FOR_CSV && fs.writeFileSync("TECH.ALL.csv", transposedTable);

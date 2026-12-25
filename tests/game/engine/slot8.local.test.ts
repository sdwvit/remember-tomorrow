import {appendFileSync} from "node:fs"; const log=(...args:unknown[])=>appendFileSync("/tmp/slot8-result",JSON.stringify(args)+"\n")
import {it,expect} from 'vitest'
import {readFileSync} from 'node:fs'
import {restoreEngine} from '../../../src/game/engine'
import { installScriptData } from "../../../src/game/engine/ai/vmhost";
import { readScriptText } from "../../../src/game/engine/ai/vm/scriptFile";
it('restores Alpha Rat',()=>{
installScriptData({text:readScriptText()})
const engine=restoreEngine(JSON.parse(readFileSync('/home/sdwvit/Downloads/slot8 (1).json','utf8')).payload.engine)
for(let i=0;i<=100;i++){
const snap=engine.snapshot()
const f=snap.fleets.find(f=>f.id===131368)
if(i===0||!f||i===100) log(i,snap.knownStars?.includes(0),JSON.stringify(f)?.slice(0,400),snap.fleets.length)
if(!f) break
const r=engine.dispatch({type:'advanceStep'})
if(!r.ok){log(r);break}
}
},30000)

/** Reproducible baseline runs using the same kernels and defaults as the stand.
 * Run from anywhere. Existing results are compared unless --write is explicit.
 */
import {readFileSync,writeFileSync,mkdirSync} from "node:fs"
import {isDeepStrictEqual} from "node:util"
import {executeStudy} from "../gui/src/research2027.js"
import {experimentById} from "../gui/src/experimentCatalog.js"

const modes={E4:"petri",E5:"cascade",E6:"misinformation"}
const flags=process.argv.slice(2)
const ids=flags.filter(x=>x!=="--write")
if(ids.some(id=>!Object.hasOwn(modes,id))) throw Error("Usage: node research/baseline.mjs [E4 E5 E6] [--write]")
for(const id of ids.length?ids:Object.keys(modes)){
 const study=modes[id]
 if(experimentById(id).tab!=="study-"+study)throw Error("Inconsistent route "+id)
 const run=executeStudy(study,{})
 const {elapsedMs,pairedRuns,replaySample,replay,metricPassport,...summary}=run
 const dir=new URL("./"+id+"/results/",import.meta.url)
 const file=new URL("baseline.json",dir)
 const value={experiment:id,scope:"synthetic-defaults",...summary}
 const text=JSON.stringify(value,null,2)+"\n"
 if(flags.includes("--write")){
  mkdirSync(dir,{recursive:true})
  writeFileSync(file,text)
 }else if(!isDeepStrictEqual(JSON.parse(text),JSON.parse(readFileSync(file,"utf8")))){
  throw Error("Baseline mismatch for "+id)
 }
 console.log(id,run.rows.length,run.verdict??"rows",flags.includes("--write")?"saved":"verified")
}

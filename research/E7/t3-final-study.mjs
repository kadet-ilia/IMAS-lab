import {pathToFileURL} from "node:url";
import {runFinalStudyT3} from "../../gui/src/trustT3/t3-final-study.mjs";
export * from "../../gui/src/trustT3/t3-final-study.mjs";
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)console.log(JSON.stringify(runFinalStudyT3({runs:Number(process.argv[2]??30),n:Number(process.argv[3]??21),seed:Number(process.argv[4]??20270117),horizon:Number(process.argv[5]??160),advisory:process.argv[6]==="advisory"}),null,2));

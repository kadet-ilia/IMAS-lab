import {pathToFileURL} from "node:url";
import {runContextEProcessStudy} from "../../gui/src/trustT3/t3-context-eprocess.mjs";
export * from "../../gui/src/trustT3/t3-context-eprocess.mjs";
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)console.log(JSON.stringify(runContextEProcessStudy({runs:Number(process.argv[2]??10000)}),null,2));

import {pathToFileURL} from "node:url";
import {runFinalConfirmationT3} from "../../gui/src/trustT3/t3-final-confirmation.mjs";
export * from "../../gui/src/trustT3/t3-final-confirmation.mjs";
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)console.log(JSON.stringify(runFinalConfirmationT3({runs:Number(process.argv[2]??30),n:Number(process.argv[3]??21),seed:Number(process.argv[4]??20270118),horizon:Number(process.argv[5]??160)}),null,2));

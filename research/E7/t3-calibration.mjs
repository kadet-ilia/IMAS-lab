import {pathToFileURL} from "node:url";
import {runCalibration} from "../../gui/src/trustT3/t3-calibration.mjs";
export * from "../../gui/src/trustT3/t3-calibration.mjs";
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)console.log(JSON.stringify(runCalibration({runs:process.argv[2]===undefined?20000:Number(process.argv[2])}),null,2));

import {pathToFileURL} from "node:url";
import {runOperatorComparison} from "../../gui/src/trustT3/t3-operator-comparison.mjs";
export * from "../../gui/src/trustT3/t3-operator-comparison.mjs";
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)console.log(JSON.stringify(runOperatorComparison({runs:Number(process.argv[2]??60),seed:Number(process.argv[3]??20261225),warmup:Number(process.argv[4]??40),beta:Number(process.argv[5]??.1)}),null,2));

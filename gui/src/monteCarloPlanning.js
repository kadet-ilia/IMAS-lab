import {wilson95} from "./statistics2027.js";
import {worstCaseWilsonPrecision,planPairedBinaryPrecision} from "./researchStatisticalAudit.js";

/** Prospective run-number planning, not post-hoc "observed power" or field calibration. */
export function planMonteCarlo({runs,targetHalfWidth=.05,minimumEffect=.05,discordance=.2,studyId="uncertainty"}){
 if(!Number.isInteger(runs)||runs<1||runs>1000000)throw Error("R должно быть целым и положительным");
 if(!["trust","uncertainty","probgraph","cascade","misinformation"].includes(studyId))
  throw Error("Формальная достижимость E4 не требует статистического планирования Монте-Карло");
 const wilson=worstCaseWilsonPrecision(targetHalfWidth);
 const paired=planPairedBinaryPrecision({minimumEffect,discordance});
 const midpoint=wilson95(Math.floor(runs/2),runs);
 const actualHalfWidth=(midpoint.upper-midpoint.lower)/2;
 return {studyId,runs,targetHalfWidth,minimumEffect,discordance,
  requiredRunsForPrecision:wilson.requiredIndependentRuns,
  requiredPairsForComparison:paired.requiredPairs,
  worstCaseHalfWidth:actualHalfWidth,
  precisionGoalMet:actualHalfWidth<=targetHalfWidth+1e-12,
  expectedTailEquivalents:studyId==="cascade"?.05*runs:null,
  tailUnderTen:studyId==="cascade"&&.05*runs<10,
  precisionMethod:wilson.method,powerMethod:paired.method,
  assumptions:"Одна независимая реализация — один прогон. Для сравнения Δ и discordance предполагаются заранее, а не оцениваются по полученному p. Интервалы описывают только вариацию Монте-Карло; нет оценки модельной ошибки, редких событий или внешней калибровки."};
}

/** Fixed-sample normal approximation, independent paired run differences.
 * Assumed pilot SD, not observed power of the completed experiment. */
export function planE1PairedRMSE({pilotSD,targetHalfWidth,minimumEffect,power=.8}){
 if(![pilotSD,targetHalfWidth,minimumEffect].every(v=>Number.isFinite(v)&&v>0)||![.8,.9,.95].includes(power))throw Error("Требуются положительные конечные SD, полуширина и эффект; мощность 0,8/0,9/0,95");
 const z=1.959963984540054,zp=power===.8?.8416212335729143:power===.9?1.2815515655446004:1.6448536269514722;
 const n=v=>Math.max(2,Math.ceil(v));
 const requiredRunsForPrecision=n((z*pilotSD/targetHalfWidth)**2);
 const requiredPairsForComparison=n(((z+zp)*pilotSD/minimumEffect)**2);
 if(![requiredRunsForPrecision,requiredPairsForComparison].every(Number.isSafeInteger))throw Error("Расчётное R превышает допустимую числовую точность");
 return {requiredRunsForPrecision,requiredPairsForComparison,recommendedRuns:Math.max(requiredRunsForPrecision,requiredPairsForComparison),power,alpha:.05,method:"normal approximation; two-sided conservative planning"};
}

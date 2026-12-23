// Offline acceptance gates. Missing evidence never passes; synthetic results
// cannot satisfy native regression or operational conditional calibration.
export function assessT3Acceptance(evidence={}){
 const finite=x=>typeof x==="number"&&Number.isFinite(x);
 const gates=[
 ["nativeRegression",evidence.nativeRegression===true,"Native full regression"],
 ["pairedComparison",evidence.pairedComparison===true&&Number.isSafeInteger(evidence.independentRuns)&&evidence.independentRuns>=60,"Native paired T1/T2/T3, >=60 runs per scenario"],
 ["nominalAvailability",finite(evidence.nominalOperationalCoverage)&&evidence.nominalOperationalCoverage>=.95,"Nominal operational coverage >=.95"],
 ["contextCalibration",evidence.conditionalCalibration===true,"Predictable conditional baseline independently justified"],
 ["scale",Array.isArray(evidence.scaleSizes)&&[21,50,100,160].every(n=>evidence.scaleSizes.includes(n))&&evidence.scaleFullHorizon===true,"Full horizon at four scales"],
 ["risk",evidence.riskBudgetVerified===true,"Statistical risk allocation and assumptions verified"],
 ["persistence",evidence.durableAuthenticatedState===true,"Durable authenticated state and antirollback"],
 ["reproducibility",evidence.reproducibleArtifacts===true,"Pinned configuration, seeds and results"]
 ].map(([id,pass,requirement])=>({id,pass,requirement}));
 return {ready:gates.every(g=>g.pass),passed:gates.filter(g=>g.pass).length,total:gates.length,gates,scope:"research acceptance checklist; not a certification or proof of security"};
}

// Diagnostic counters, not a statistical detector of malicious intent.
// Missingness never grants trust and never latches a quarantine here.
const nat=x=>Number.isSafeInteger(x)&&x>=0;
export function stepAvailabilityT3(previous,{groups,observed,badBound,contextVerified,distinctRoster,patience=3}={}){
 if(!nat(groups)||groups<1||!nat(observed)||observed>groups||!nat(badBound)||2*badBound>=groups||typeof contextVerified!=="boolean"||typeof distinctRoster!=="boolean"||!nat(patience)||patience<1)throw new RangeError("invalid availability diagnostic");
 const missing=groups-observed,quorum=distinctRoster&&observed>2*badBound;
 const next=(k,condition)=>condition?(previous?.[k]??0)+1:0;
 const missingStreak=next("missingStreak",missing>0),quorumLossStreak=next("quorumLossStreak",!quorum),contextLossStreak=next("contextLossStreak",!contextVerified);
 return Object.freeze({groups,observed,missing,deliveryFraction:observed/groups,quorum,contextVerified,distinctRoster,missingStreak,quorumLossStreak,contextLossStreak,
  persistentMissing:missingStreak>=patience,persistentQuorumLoss:quorumLossStreak>=patience,persistentContextLoss:contextLossStreak>=patience,
  scope:"availability diagnostic; no inference of compromise"});
}

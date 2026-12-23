export const OPENROUTER_MODELS=Object.freeze([
  ["nvidia/nemotron-3-ultra-550b-a55b:free","chat"],
  ["nvidia/nemotron-3.5-super-vl:free","chat"],
  ["perplexity/pplx-decider-v1.3:free","decisions"],
  ["nvidia/nemotron-3.5-lightning:free","chat"],
  ["nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free","chat"],
  ["google/gemma-4-26b-a4b-it:free","chat"],
  ["google/gemma-4-31b-it:free","chat"]
].map(([modelId,api])=>Object.freeze({modelId,api})));
const zero=v=>v===0||(typeof v==="string"&&/^0+(?:\.0+)?$/.test(v));
export function zeroPricing(p){
  return p!==null&&typeof p==="object"&&!Array.isArray(p)&&Object.hasOwn(p,"prompt")&&Object.hasOwn(p,"completion")&&
    Object.values(p).every(zero);
}
export function catalogModels(payload){
  if(!Array.isArray(payload?.data))throw new Error("BAD_CATALOG");
  return OPENROUTER_MODELS.map(entry=>{
    const rows=payload.data.filter(row=>row?.id===entry.modelId);
    const row=rows.length===1?rows[0]:null;
    const freeVerified=!!row&&zeroPricing(row.pricing);
    const modalities=row?.architecture;
    const text=Array.isArray(modalities?.input_modalities)&&modalities.input_modalities.includes("text")&&
      Array.isArray(modalities?.output_modalities)&&modalities.output_modalities.includes("text");
    return Object.freeze({...entry,executionLocation:"cloud",verifiedLocal:false,freeVerified,
      availability:row?"listed":rows.length>1?"ambiguous":"not_listed",
      eligible:entry.api==="chat"&&freeVerified&&text,
      capabilities:text?["completion","streaming"]:[],
      providerVision:text&&modalities.input_modalities.includes("image"),
      structuredOutput:"unknown",
      contextWindow:Number.isSafeInteger(row?.context_length)&&row.context_length>0?row.context_length:null,
      supportedParameters:Object.freeze(Array.isArray(row?.supported_parameters)?row.supported_parameters.filter(x=>typeof x==="string").slice(0,100):[])});
  });
}

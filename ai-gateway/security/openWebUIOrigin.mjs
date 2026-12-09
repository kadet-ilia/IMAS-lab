import {GatewayError} from "../core/gateway.mjs";
const fail=()=>{throw new GatewayError("NETWORK_POLICY_DENIED");};
// An operator-selected, exact RFC1918/loopback IPv4 origin. No DNS, paths, credentials,
// redirects or public Internet addresses. Plain HTTP is opt-in and not LOCAL_ONLY.
export function openWebUIOrigin(value,{allowHttp=false}={}){
 if(typeof value!=="string"||!/^https?:\/\/[0-9.]+(?::[0-9]{1,5})?\/?$/.test(value))fail();
 let url;try{url=new URL(value);}catch{fail();}
 const original=value.replace(/^https?:\/\//,"").replace(/\/$/,"").split(":")[0];
 const parts=original.split(".");
 if(parts.length!==4||parts.some(x=>! /^(?:0|[1-9][0-9]{0,2})$/.test(x)||Number(x)>255)||url.hostname!==original)fail();
 const [a,b]=parts.map(Number);
 if(!(a===10||a===127||a===172&&b>=16&&b<=31||a===192&&b===168))fail();
 if(url.protocol==="http:"&&!allowHttp)fail();
 if(url.port==="0"||url.username||url.password||url.pathname!=="/"||url.search||url.hash)fail();
 return url.origin;
}

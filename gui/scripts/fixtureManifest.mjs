import {existsSync,readFileSync,writeFileSync} from "node:fs";
// A validated digest does not need to be rewritten. Preserve existing CRLF
// checkouts as well as canonical LF; Git attributes govern new checkouts.
export function ensureFixtureManifest(file,hash,regenerate=false){
 if(!/^[a-f0-9]{64}$/.test(hash))throw Error("Invalid expected SHA-256");
 if(existsSync(file)&&readFileSync(file,"utf8").trim()===hash)return false;
 if(!regenerate)throw Error("E2: не совпадает SHA-256 эталонного набора");
 writeFileSync(file,hash+"\n");return true;
}

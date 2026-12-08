// A bootstrap operator credential, not an end-user identity/session system.
export async function operatorAuthorized(request, secret) {
  if (typeof secret !== "string" || secret.length < 32 || secret.length > 512) return false;
  const header = request.headers.get("authorization") || "";
  if (!header.startsWith("Bearer ") || header.length > 519) return false;
  const enc = new TextEncoder();
  const [a,b] = await Promise.all([header.slice(7),secret].map(s=>crypto.subtle.digest("SHA-256",enc.encode(s))));
  const left=new Uint8Array(a),right=new Uint8Array(b);
  let diff=0;
  for(let i=0;i<left.length;i++) diff|=left[i]^right[i];
  return diff===0;
}

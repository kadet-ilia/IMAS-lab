// Explicit allowlist for the published stand. No URL or saved-state override.
export const PUBLIC_RESEARCH_TABS = Object.freeze(["study-uncertainty"]);
const PUBLIC_TABS = Object.freeze(["trace","mc","sensitivity","stability","data","help2027",...PUBLIC_RESEARCH_TABS]);
export const isPublicResearchTab = tab => PUBLIC_RESEARCH_TABS.includes(tab);
export const normalizePublicTab = tab => PUBLIC_TABS.includes(tab) ? tab : "trace";

// The packet validator can replay a Petri net only in the full research build.
export function executeStudy() { throw new Error("Unpublished experiment"); }

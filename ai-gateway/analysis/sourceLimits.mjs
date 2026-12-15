// Source ingestion is not an LLM context budget. Keep bounded local/browser
// allocations; allow room for request metadata, group IDs and ISAP role plans.
export const SOURCE_MAX_BYTES=128*1024*1024;
export const SOURCE_MAX_NODES=16000000;
export const SOURCE_ENVELOPE_MAX_BYTES=SOURCE_MAX_BYTES+64*1024;
export const SOURCE_REQUEST_MAX_BYTES=SOURCE_MAX_BYTES+2*1024*1024;
export const SOURCE_MAX_MIB=SOURCE_MAX_BYTES/(1024*1024);

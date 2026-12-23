// Integer sentinels of the native AI code.

/** int32 minimum: the start of a "best so far" search (any real score beats it), and the x87 "integer indefinite". */
export const INT32_MIN = -0x80000000;
/** uint32 maximum: "no limit" (unlimited range, the player's maximum route length, the empire of an empty cache entry). */
export const UINT32_MAX = 0xffffffff;
/** 004aef10: the maximum route length of an AI race (the player's is UINT32_MAX). */
export const AI_ROUTE_LIMIT = 0x80000000;

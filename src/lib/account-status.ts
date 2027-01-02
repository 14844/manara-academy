/** Shared by client and server. An account the platform stopped: nothing in it changes, it just can't be used. */
export const STOPPED_STATUSES = ["blocked", "suspended", "rejected"] as const
export const isStopped = (status: unknown) => (STOPPED_STATUSES as readonly unknown[]).includes(status)

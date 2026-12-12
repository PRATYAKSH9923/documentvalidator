export class NotFoundError extends Error {}

/** The requested transition is not valid from the run's current state. */
export class RunStateError extends Error {}

/** A hard stop (step budget or deadline) was hit; the run cannot continue. */
export class RunLimitError extends Error {}

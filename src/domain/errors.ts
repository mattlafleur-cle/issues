/** A record is missing or belongs to another client or team. The message never says which. */
export class ScopeError extends Error {
  constructor(what = "Record") {
    super(`${what} is not available in this workspace.`);
    this.name = "ScopeError";
  }
}

export class RuleError extends Error {
  constructor(
    message: string,
    readonly fields: Record<string, string> = {},
  ) {
    super(message);
    this.name = "RuleError";
  }
}

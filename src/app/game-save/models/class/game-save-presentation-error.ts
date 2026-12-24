export class GameSavePresentationError extends Error {
  constructor(
    readonly code: string,
    readonly params: Record<string, unknown> = {},
    fallbackMessage = code,
    name = 'Error',
  ) {
    super(fallbackMessage);
    this.name = name;
  }
}

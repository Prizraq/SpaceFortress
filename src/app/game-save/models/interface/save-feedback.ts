export interface SaveFeedback {
  code: string;
  params?: Record<string, unknown>;
  causeCode?: string;
  causeParams?: Record<string, unknown>;
}

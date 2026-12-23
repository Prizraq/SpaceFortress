export type FinancialWarningMessage =
  | { readonly code: 'deficit-started' }
  | { readonly code: 'buildings-disabled'; readonly count: number }
  | { readonly code: 'recovery-complete' }
  | { readonly code: 'deficit-resolved-buildings-still-disabled' };

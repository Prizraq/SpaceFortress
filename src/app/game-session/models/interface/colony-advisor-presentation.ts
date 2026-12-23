export type AdvisorRecommendation =
  | { readonly code: 'enable-supply' | 'rebalance-supply' | 'build-supply'; readonly resource: 'water' | 'food' }
  | { readonly code: 'rebalance-workers' | 'build-housing' | 'enable-financial-building' | 'enable-building' | 'restore-energy' | 'disable-empty-mine' | 'preserve-deposit' | 'reduce-maintenance' | 'reduce-water-use' };

export type AdvisorUiText =
  | 'drawer-toggle' | 'active-warnings' | 'tablist-label' | 'overview-heading'
  | 'back-to-map' | 'open-surface' | 'residents-housing' | 'employed-available'
  | 'satisfaction' | 'no-residents' | 'water-stock-balance' | 'food-stock-balance'
  | 'free-energy' | 'warnings-label' | 'no-warnings' | 'no-colonies'
  | 'forecast-countdown' | 'forecast-note' | 'journal-heading' | 'journal-empty'
  | 'research-loading' | 'research-error' | 'ships-loading' | 'ships-error'
  | 'routes-loading' | 'routes-error' | 'dismiss-financial-notification';


import type { ResearchId } from '../../../research/models/interface/research-id';

export type ResearchProblem = { readonly code: 'paused' | 'not-researchable' | 'already-completed' | 'requirements-incomplete' | 'lab-required' | 'lab-busy' | 'lab-inactive' | 'resources-insufficient' };
export type ResearchStopProblem = { readonly code: 'paused' | 'assignment-missing' };
export type ShipyardProblem = { readonly code: 'paused' | 'facility-missing' | 'facility-inactive' | 'facility-busy' | 'resources-insufficient' | 'credits-insufficient' | 'id-exhausted' | 'project-missing' | 'colony-missing' } | { readonly code: 'research-required'; readonly researchId: ResearchId };
export type ColonizationProblem = { readonly code: 'paused' | 'already-colonized' | 'flight-already-destined' | 'colony-ship-missing' | 'origin-missing' } | { readonly code: 'launch-gas-insufficient'; readonly cost: number } | { readonly code: 'planet-missing'; readonly role: 'origin' | 'destination' | 'either' };
export type RecallFlightProblem = { readonly code: 'paused' | 'flight-missing' | 'trade-recall-unsupported' | 'already-recalling' };
export type TradeProblem =
  | { readonly code: 'paused' | 'origin-required' | 'invalid-cargo' | 'empty-cargo' | 'same-colony' | 'origin-colony-missing' | 'destination-colony-missing' | 'ship-missing' | 'origin-spaceport-missing' | 'destination-spaceport-missing' | 'resources-insufficient' | 'capacity-unconfigured' | 'origin-or-ship-missing' | 'destination-planet-missing' }
  | { readonly code: 'launch-gas-insufficient'; readonly requiredGas: number }
  | { readonly code: 'over-capacity'; readonly used: string; readonly capacity: number };
export type TradeRouteProblem =
  | { readonly code: 'paused' | 'route-id-exhausted' | 'route-missing' | 'origin-required' | 'stops-required' | 'origin-in-stops' | 'duplicate-stop' | 'origin-spaceport-missing' | 'stop-spaceport-missing' | 'ship-required' | 'ship-not-cargo' | 'ship-not-at-origin' | 'ship-assigned' | 'ship-busy' | 'cargo-leg-count' | 'invalid-cargo' | 'capacity-unconfigured' | 'route-paused' | 'ship-in-flight' | 'ship-not-at-colony' | 'next-leg-missing' | 'next-leg-unavailable' | 'launch-gas-insufficient' | 'cargo-unavailable' | 'destination-unavailable' }
  | { readonly code: 'over-capacity' | 'partial-over-capacity'; readonly capacity: number };
export type TradeRouteWaitReason = 'launch-gas-insufficient' | 'cargo-unavailable' | 'waiting-resources';

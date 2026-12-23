import type { ResearchId } from '../../../research/models/interface/research-id';

export type ResearchProblem = { readonly code: 'paused' | 'not-researchable' | 'already-completed' | 'requirements-incomplete' | 'lab-required' | 'lab-busy' | 'lab-inactive' | 'resources-insufficient' };
export type ResearchStopProblem = { readonly code: 'paused' | 'assignment-missing' };
export type ShipyardProblem = { readonly code: 'paused' | 'facility-missing' | 'facility-inactive' | 'facility-busy' | 'resources-insufficient' | 'credits-insufficient' | 'id-exhausted' | 'project-missing' | 'colony-missing' } | { readonly code: 'research-required'; readonly researchId: ResearchId };
export type ColonizationProblem = { readonly code: 'paused' | 'already-colonized' | 'flight-already-destined' | 'colony-ship-missing' | 'origin-missing' } | { readonly code: 'launch-gas-insufficient'; readonly cost: number } | { readonly code: 'planet-missing'; readonly role: 'origin' | 'destination' | 'either' };
export type RecallFlightProblem = { readonly code: 'paused' | 'flight-missing' | 'trade-recall-unsupported' | 'already-recalling' };

import { colonyGrid, gridSize } from '../../planet/domain/colony-grid';
import { colonyWorkforce } from '../../planet/domain/colony-workforce';
import { BuildingType } from '../../planet/models/enum/building-type';
import { Colony } from '../../planet/models/interface/colony';
import { freezeResearch } from '../helpers/research-snapshot';
import { RESEARCH_RESOURCE_KEYS } from '../models/class/research-constants';
import type { ResearchCost } from '../models/interface/research-cost';
import type { ResearchDefinition } from '../models/interface/research-definition';
import type { ResearchId } from '../models/interface/research-id';
import type { ResearchProject } from '../models/interface/research-project';
import type { ResearchState } from '../models/interface/research-state';
import { technology } from './research-catalogue';
import type { ResearchProblem } from '../../game-session/models/interface/operation-problems';

export function laboratories(colonies: readonly Colony[]) {
  return colonies.flatMap((colony) => {
    const buildings = colony.buildings.filter((building) => building.type === BuildingType.ResearchLab);
    if (!buildings.length) return [];
    const workforce = colonyWorkforce(colony);
    const active = new Map(buildings.filter((building) => workforce.efficiency(building) > 0)
      .map((building) => [building.tile, building.id]));
    const { neighbors } = colonyGrid(gridSize(colony.planet.radius));
    return buildings.map((building) => ({
      id: building.id,
      colony,
      building,
      status: workforce.status(building),
      efficiency: workforce.efficiency(building),
      neighbors: neighbors[building.tile].flatMap((tile) => {
        const id = active.get(tile);
        return id === undefined ? [] : [id];
      }),
    }));
  });
}

export type Laboratory = ReturnType<typeof laboratories>[number];

export function assignedProject(state: ResearchState, labId: number): ResearchProject | undefined {
  return state.projects.find((project) => project.labs.some((lab) => lab.labId === labId));
}

export function missingRequirements(state: ResearchState, definition: ResearchDefinition) {
  return definition.requires.filter((id) => !state.completed.includes(id));
}

export function startProblem(
  state: ResearchState,
  definition: ResearchDefinition,
  lab: Laboratory | undefined,
  paused: boolean,
): ResearchProblem | null {
  if (paused) return { code: 'paused' };
  const spec = definition.research;
  if (!spec) return { code: 'not-researchable' };
  if (state.completed.includes(definition.id)) return { code: 'already-completed' };
  if (missingRequirements(state, definition).length) return { code: 'requirements-incomplete' };
  if (!lab) return { code: 'lab-required' };
  if (assignedProject(state, lab.id)) return { code: 'lab-busy' };
  if (lab.efficiency === 0) return { code: 'lab-inactive' };
  if (RESEARCH_RESOURCE_KEYS.some((resource) => lab.colony.stocks[resource] < spec.cost[resource]))
    return { code: 'resources-insufficient' };
  return null;
}

export function assignLab(
  state: ResearchState, id: ResearchId, labId: number, paid: ResearchCost, startedAt: number,
): ResearchState {
  const assignment = { labId, paid, startedAt };
  const existing = state.projects.find((project) => project.technologyId === id);
  return freezeResearch({
    ...state,
    projects: existing
      ? state.projects.map((project) => project === existing ? { ...project, labs: [...project.labs, assignment] } : project)
      : [...state.projects, { technologyId: id, progress: 0, labs: [assignment] }],
  });
}

export function withdrawLab(state: ResearchState, project: ResearchProject, labId: number): ResearchState {
  const labs = project.labs.filter((lab) => lab.labId !== labId);
  return freezeResearch({
    ...state,
    projects: state.projects.flatMap((item) =>
      item !== project ? [item] : labs.length || item.progress > 0 ? [{ ...item, labs }] : []),
  });
}

function requiredWork(id: ResearchId): number {
  const spec = technology(id).research;
  if (!spec) throw new Error(`Technology is not researchable: ${id}`);
  return spec.seconds * 1000;
}

export function progressFraction(project: ResearchProject): number {
  return project.progress / requiredWork(project.technologyId);
}

export function refundFor(project: ResearchProject, paid: ResearchCost): ResearchCost {
  const remaining = 1 - progressFraction(project);
  const refund = (amount: number) => Math.floor(amount * remaining * 10 + 1e-9) / 10;
  return { minerals: refund(paid.minerals), water: refund(paid.water), gas: refund(paid.gas) };
}

export function researchRate(labs: readonly Laboratory[], ids: readonly number[]) {
  const active = new Map(labs.filter((lab) => lab.efficiency > 0 && ids.includes(lab.id)).map((lab) => [lab.id, lab]));
  const contributions = [...active].map(([id, lab]) => {
    const sameProject = lab.neighbors.filter((neighborId) => active.has(neighborId)).length;
    return { id, rate: lab.efficiency *
      (1 + 0.05 * Math.min(3, lab.neighbors.length) + 0.10 * Math.min(3, sameProject)) };
  }).sort((a, b) => b.rate - a.rate || a.id - b.id);
  // The strongest lab works at full rate; each additional lab contributes 80%.
  return new Map(contributions.map(({ id, rate }, index) => [id, index === 0 ? rate : rate * 0.8]));
}

export function estimateSeconds(
  id: ResearchId, project: ResearchProject | undefined, labs: readonly Laboratory[], extraLabId?: number,
): number | null {
  const ids = project?.labs.map((lab) => lab.labId) ?? [];
  if (extraLabId !== undefined && !ids.includes(extraLabId)) ids.push(extraLabId);
  const rate = [...researchRate(labs, ids).values()].reduce((sum, value) => sum + value, 0);
  return rate ? Math.ceil((requiredWork(id) - (project?.progress ?? 0)) / rate / 1000) : null;
}

export function advanceResearch(
  state: ResearchState, colonies: readonly Colony[], end: number, interval: number,
): ResearchState {
  if (!state.projects.some((project) => project.labs.length)) return state;
  const labs = laboratories(colonies);
  const completed = [...state.completed];
  const start = end - interval;
  let changed = false;
  const projects = state.projects.flatMap((project) => {
    const boundaries = [...new Set([start, ...project.labs
      .map((lab) => lab.startedAt).filter((time) => time > start && time < end), end])].sort((a, b) => a - b);
    let work = 0;
    for (let index = 1; index < boundaries.length; index++) {
      const from = boundaries[index - 1];
      const ids = project.labs.filter((lab) => lab.startedAt <= from).map((lab) => lab.labId);
      const rates = researchRate(labs, ids);
      const rate = [...rates.values()].reduce((sum, value) => sum + value, 0);
      work += rate * (boundaries[index] - from);
    }
    if (!work) return [project];
    changed = true;
    const progress = project.progress + work;
    if (progress + 1e-8 < requiredWork(project.technologyId)) return [{ ...project, progress }];
    completed.push(project.technologyId);
    return [];
  });
  return changed ? freezeResearch({ completed, projects }) : state;
}

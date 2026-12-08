import type { ResearchState } from '../models/interface/research-state';

export function freezeResearch(state: ResearchState): ResearchState {
  return Object.freeze({
    completed: Object.freeze([...state.completed]),
    projects: Object.freeze(state.projects.map((project) => Object.freeze({
      ...project,
      labs: Object.freeze(project.labs.map((lab) => Object.freeze({
        ...lab, paid: Object.freeze({ ...lab.paid }),
      }))),
    }))),
  });
}

import type { SpaceshipState } from '../models/interface/spaceship-state';

export function freezeSpaceshipState(state: SpaceshipState): SpaceshipState {
  return Object.freeze({
    nextId: state.nextId,
    ships: Object.freeze(state.ships.map((ship) => Object.freeze({ ...ship }))),
    projects: Object.freeze(state.projects.map((project) => Object.freeze({
      ...project, paid: Object.freeze({ ...project.paid }),
    }))),
    ...(state.flights?.length
      ? { flights: Object.freeze(state.flights.map((flight) =>
        Object.freeze(flight.mission === 'trade'
          ? { ...flight, cargo: Object.freeze({ ...flight.cargo }) }
          : { ...flight }),
      )) }
      : {}),
  });
}

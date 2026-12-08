import * as ColonyDiagnostics from '../../planet/domain/colony-diagnostics';
import { Colony } from '../../planet/models/interface/colony';
import type { ColonyProblem } from '../../planet/models/interface/colony-problem';
import { JOURNAL_LIMIT } from '../models/class/game-session-constants';
import type { ColonyIssue } from '../models/interface/colony-issue';
import type { Journal } from '../models/interface/journal';
import type { JournalEntry } from '../models/interface/journal-entry';
import type { JournalObservation } from '../models/interface/journal-observation';

type Colonies = Readonly<Record<string, Colony>>;

export function initialize(colonies: Colonies, entries: readonly JournalEntry[] = []): Journal {
  return {
    entries: Object.freeze(entries.map((entry) => Object.freeze(copyEntry(entry, true)))),
    observed: observe(colonies),
  };
}

export function copyEntry(entry: JournalEntry, freezeIssue = false): JournalEntry {
  if (!('issue' in entry)) return { ...entry };
  const issue = { ...entry.issue };
  return { ...entry, issue: freezeIssue ? Object.freeze(issue) : issue };
}

export function advance(journal: Journal, colonies: Colonies, gameTime: number): Journal {
  const observed = observe(colonies, journal.observed);
  const additions: JournalEntry[] = [];
  for (const [planetId, next] of observed) {
    const before = journal.observed.get(planetId);
    if (!before || before === next) continue;
    const event = { gameTime, planetId };
    const completed = next.colony.buildings.filter((building) => building.completed);
    const pending = before.colony.buildings.filter((building) => !building.completed);
    for (const building of completed
      .filter((item) => pending.some((site) => site.id === item.id))
      .sort((first, second) => first.id - second.id)) {
      additions.push({
        ...event, kind: 'construction-completed', buildingId: building.id, buildingType: building.type,
      });
    }
    for (const [key, issue] of before.issues) {
      if (!next.issues.has(key)) additions.push({ ...event, kind: 'problem-resolved', issue });
    }
    for (const [key, issue] of next.issues) {
      if (before.issues.has(key)) continue;
      if (issue.code === 'financially-disabled') {
        additions.push({
          ...event, kind: 'financial-shutdown', buildingId: issue.buildingId, buildingType: issue.buildingType,
        });
      } else {
        additions.push({ ...event, kind: 'problem-started', issue });
      }
    }
  }
  return {
    entries: additions.length
      ? Object.freeze([...journal.entries, ...additions.map((entry) => Object.freeze(entry))].slice(-JOURNAL_LIMIT))
      : journal.entries,
    observed,
  };
}

function observe(colonies: Colonies, previous?: ReadonlyMap<string, JournalObservation>) {
  return new Map(Object.keys(colonies).sort().map((id) => {
    const colony = colonies[id];
    const prior = previous?.get(id);
    if (prior?.colony === colony) return [id, prior];
    const issues = ColonyDiagnostics.inspectColony(colony).problems.map((problem) => {
      const issue = Object.freeze(describe(problem));
      const key = 'buildingId' in issue ? `${issue.code}:${issue.buildingId}` : issue.code;
      return [key, issue] as const;
    });
    issues.sort(([first], [second]) => first.localeCompare(second));
    return [id, { colony, issues: new Map(issues) }];
  }));
}

function describe(problem: ColonyProblem): ColonyIssue {
  switch (problem.kind) {
    case 'supply-shortage': return { code: `${problem.resource}-shortage` };
    case 'supply-risk':
    case 'deposit-risk': return { code: `${problem.resource}-risk` };
    case 'deposit-depleted': return { code: `${problem.resource}-depleted` };
    case 'bootstrap-blocked': return { code: `${problem.resource}-blocked` };
    case 'negative-finances': return { code: problem.kind };
    case 'understaffed':
    case 'no-energy':
    case 'disabled':
      return {
        code: problem.kind === 'disabled' && problem.financial ? 'financially-disabled' : problem.kind,
        buildingId: problem.buildingId,
        buildingType: problem.buildingType,
      };
  }
}

import { BuildError } from '../enum/build-error';
import { BuildingOperationError } from '../enum/building-operation-error';
import { BuildingStatus } from '../enum/building-status';
import { DemolitionError } from '../enum/demolition-error';
import { WorkerPriority } from '../enum/worker-priority';

export const BUILDING_OPERATION_ERROR_LABELS: Readonly<Record<BuildingOperationError, string>> = {
  [BuildingOperationError.Paused]: 'Игра на паузе: изменение зданий недоступно',
  [BuildingOperationError.ColonyMissing]: 'Колония не инициализирована',
  [BuildingOperationError.BuildingMissing]: 'Здание не найдено',
  [BuildingOperationError.Protected]: 'Главную базу и жилые комплексы нельзя отключать',
  [BuildingOperationError.Construction]: 'Сначала завершите строительство',
  [BuildingOperationError.InvalidWorkerPriority]: 'Недопустимый приоритет работников',
};

export const WORKER_PRIORITY_LABELS: Readonly<Record<WorkerPriority, string>> = {
  [WorkerPriority.High]: 'Высокий',
  [WorkerPriority.Normal]: 'Обычный',
  [WorkerPriority.Low]: 'Низкий',
};

export const DEMOLITION_ERROR_LABELS: Readonly<Record<DemolitionError, string>> = {
  [DemolitionError.Paused]: 'Игра на паузе: изменение зданий недоступно',
  [DemolitionError.ColonyMissing]: 'Колония не инициализирована',
  [DemolitionError.BuildingMissing]: 'Здание не найдено',
  [DemolitionError.BaseProtected]: 'Главную базу нельзя снести',
  [DemolitionError.Energy]: 'Сначала освободите энергию или постройте другую энергостанцию',
  [DemolitionError.ResearchActive]: 'Сначала снимите лабораторию с исследования во вкладке «Исследование»',
  [DemolitionError.ShipyardActive]: 'Сначала отмените производство корабля на этой верфи',
  [DemolitionError.TradeRouteActive]: 'Сначала удалите торговый маршрут, использующий этот космодром',
};

export const BUILD_ERROR_LABELS: Readonly<Record<BuildError, string>> = {
  [BuildError.IdExhausted]: 'Исчерпан безопасный диапазон идентификаторов зданий',
  [BuildError.Paused]: 'Игра на паузе: изменение зданий недоступно',
  [BuildError.ColonyMissing]: 'Колония не инициализирована',
  [BuildError.TechnologyRequired]: 'Сначала изучите требуемую космическую технологию в разделе исследований',
  [BuildError.BaseExists]: 'Главная база уже размещена',
  [BuildError.BaseRequired]: 'Сначала завершите главную базу',
  [BuildError.MapFull]: 'Нет свободных участков',
  [BuildError.Depleted]: 'Месторождение исчерпано',
  [BuildError.WaterUnavailable]: 'На планете нет воды',
  [BuildError.Credits]: 'Недостаточно кредитов',
  [BuildError.Minerals]: 'Недостаточно минералов',
  [BuildError.Water]: 'Недостаточно воды',
  [BuildError.Gas]: 'Недостаточно газа',
  [BuildError.Energy]: 'Недостаточно энергии',
  [BuildError.InvalidTile]: 'Недопустимый участок',
  [BuildError.Occupied]: 'Участок уже занят',
};

export const BUILDING_STATUS_LABELS: Readonly<Record<BuildingStatus, string>> = {
  [BuildingStatus.Construction]: 'Строительство',
  [BuildingStatus.Working]: 'Работает',
  [BuildingStatus.Depleted]: 'Месторождение исчерпано',
  [BuildingStatus.NoEnergy]: 'Недостаточно энергии',
  [BuildingStatus.NoWater]: 'Недостаточно воды',
  [BuildingStatus.NoWorkers]: 'Нет работников',
  [BuildingStatus.Disabled]: 'Отключено',
  [BuildingStatus.FinanciallyDisabled]: 'Отключено: недостаточно кредитов',
};

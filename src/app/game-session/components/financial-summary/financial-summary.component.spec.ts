import { ComponentFixture, TestBed } from "@angular/core/testing";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BuildingType } from "../../../planet/models/enum/building-type";
import { FinancialSummaryComponent } from "./financial-summary.component";
import { TranslateService } from "@ngx-translate/core";
import { of } from "rxjs";
import ru from "../../../../../public/assets/i18n/ru.json";
import en from "../../../../../public/assets/i18n/en.json";
import ja from "../../../../../public/assets/i18n/ja.json";
import { LanguageCode } from "../../../localization/models/enum/language-code";
import { LocalizationService } from "../../../localization/services/localization.service";

function lookup(
  source: unknown,
  path: string,
  params?: Record<string, unknown>,
): string | undefined {
  const value = path
    .split(".")
    .reduce<unknown>(
      (current, part) =>
        current && typeof current === "object"
          ? (current as Record<string, unknown>)[part]
          : undefined,
      source,
    );
  if (typeof value !== "string") return undefined;
  return value.replace(/{{\s*(\w+)\s*}}/g, (_match, key: string) =>
    String(params?.[key] ?? ""),
  );
}

describe("FinancialSummaryComponent", () => {
  let fixture: ComponentFixture<FinancialSummaryComponent>;
  let component: FinancialSummaryComponent;
  let activeLanguage: LanguageCode;

  beforeEach(async () => {
    vi.useFakeTimers();
    activeLanguage = LanguageCode.Russian;
    await TestBed.configureTestingModule({
      imports: [FinancialSummaryComponent],
      providers: [
        {
          provide: TranslateService,
          useValue: {
            addLangs: vi.fn(),
            use: vi.fn((language: LanguageCode) => {
              activeLanguage = language;
              return of({});
            }),
            instant: vi.fn(
              (key: string, params?: Record<string, unknown>) =>
                lookup(
                  activeLanguage === LanguageCode.Russian
                    ? ru
                    : activeLanguage === LanguageCode.English
                      ? en
                      : ja,
                  key,
                  params,
                ) ?? key,
            ),
          },
        },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(FinancialSummaryComponent);
    component = fixture.componentInstance;
    component.game.setSystemPaused(false);
  });
  afterEach(() => {
    TestBed.resetTestingModule();
    vi.useRealTimers();
  });
  const text = (selector: string) =>
    fixture.nativeElement.querySelector(selector)?.textContent.trim();
  const prepare = () => {
    const game = component.game;
    const planet = game.planets()[1];
    game.openPlanet(planet);
    game.build(planet, BuildingType.Base, 0);
    vi.advanceTimersByTime(4000);
    game.build(planet, BuildingType.Minerals, 1);
    game.build(planet, BuildingType.Gas, 2);
    vi.advanceTimersByTime(6000);
    return game.createSave(new Date());
  };

  it.each([
    [5, "9007199254740991,05"],
    [65, "9007199254740991,65"],
  ])(
    "displays the exact saved money at the safe whole-credit limit with remainder %s",
    (creditRemainder, expected) => {
      const game = component.game;
      game.restoreSave({
        ...game.createSave(new Date()),
        credits: Number.MAX_SAFE_INTEGER,
        creditRemainder,
      });
      fixture.detectChanges();
      expect(text("[data-financial-credits]")).toBe(expected);
    },
  );

  it("updates shared and per-colony forecasts after a building toggle", () => {
    const game = component.game;
    const [first, second] = game.planets();
    for (const planet of [first, second]) {
      game.openPlanet(planet);
      game.build(planet, BuildingType.Base, 0);
    }
    vi.advanceTimersByTime(4000);
    game.build(first, BuildingType.Minerals, 1);
    game.build(second, BuildingType.Gas, 1);
    vi.advanceTimersByTime(6000);
    const save = game.createSave(new Date());
    game.restoreSave({
      ...save,
      credits: 10,
      creditRemainder: 73,
      colonies: save.colonies.map((colony, index) => ({
        ...colony,
        stocks: { ...colony.stocks, population: index === 0 ? 1 : 5 },
      })),
    });
    fixture.detectChanges();
    expect(text("[data-financial-credits]")).toBe("10,73");
    expect(text("[data-financial-income]")).toBe("36");
    expect(text("[data-financial-maintenance]")).toBe("30");
    expect(text("[data-financial-balance]")).toBe("+6");
    expect(
      fixture.nativeElement.querySelector("[data-financial-deficit]"),
    ).toBeNull();
    game.toggleBuilding(first, save.colonies[0].buildings[1].id);
    fixture.detectChanges();
    expect(text("[data-financial-credits]")).toBe("10,73");
    expect(text("[data-financial-maintenance]")).toBe("15");
    expect(text("[data-financial-balance]")).toBe("+21");
    expect(text(`[data-colony-finances="${first.id}"]`)).toContain(
      "доход 6, расходы 0, вклад +6",
    );
  });

  it("shows an approximate deficit forecast, freezes it on pause, and removes it at zero or positive balance", () => {
    const save = prepare();
    const game = component.game;
    const restore = (population: number, credits = 10, creditRemainder = 73) =>
      game.restoreSave({
        ...save,
        credits,
        creditRemainder,
        colonies: save.colonies.map((colony) => ({
          ...colony,
          stocks: { ...colony.stocks, population },
        })),
      });
    restore(1);
    fixture.detectChanges();
    expect(text("[data-financial-deficit]")).toContain(
      "приблизительно 27 с игрового времени",
    );
    expect(text("[data-depletion-assumptions]")).toContain(
      "будущие действия не учтены",
    );
    game.setManualPaused(true);
    vi.advanceTimersByTime(60000);
    fixture.detectChanges();
    expect(text("[data-financial-deficit]")).toContain("27 с");
    for (const population of [5, 6]) {
      restore(population);
      fixture.detectChanges();
      expect(
        fixture.nativeElement.querySelector("[data-financial-deficit]"),
      ).toBeNull();
      expect(
        fixture.nativeElement.querySelector("[data-depletion-assumptions]"),
      ).toBeNull();
    }
    restore(1, 0, 0);
    fixture.detectChanges();
    expect(text("[data-financial-deficit]")).toContain("Кредиты исчерпаны");
  });

  it("keeps financial shutdowns visible despite a funded positive forecast", () => {
    const save = prepare();
    component.game.restoreSave({
      ...save,
      colonies: save.colonies.map((colony) => ({
        ...colony,
        buildings: colony.buildings.map((building) =>
          building.type === BuildingType.Base
            ? building
            : { ...building, enabled: false, disabledByFinance: true },
        ),
      })),
    });
    fixture.detectChanges();
    expect(text("[data-financial-shutdowns]")).toContain(
      "отключено зданий — 2",
    );
    expect(text("[data-financial-shutdowns]")).toContain(
      "Минеральная шахта #2",
    );
    expect(text("[data-financial-shutdowns]")).toContain("включение — вручную");
    expect(
      fixture.nativeElement.querySelector("[data-financial-deficit]"),
    ).toBeNull();
    expect(text("[data-financial-maintenance]")).toBe("0");
  });

  it("updates visible financial text when the language changes", async () => {
    const save = prepare();
    component.game.restoreSave({
      ...save,
      credits: 10,
      colonies: save.colonies.map((colony) => ({
        ...colony,
        stocks: { ...colony.stocks, population: 1 },
      })),
    });
    fixture.detectChanges();
    expect(text("[data-financial-summary]")).toContain("Кредиты · общий счёт:");
    expect(text("[data-financial-deficit]")).toContain("приблизительно");

    await TestBed.inject(LocalizationService).switchLanguage(
      LanguageCode.English,
    );
    fixture.detectChanges();
    expect(
      fixture.nativeElement
        .querySelector("section")
        ?.getAttribute("aria-label"),
    ).toBe("Colony finances");
    expect(text("[data-financial-summary]")).toContain(
      "Credits · total balance:",
    );
    expect(text("[data-financial-deficit]")).toContain("approximately");

    await TestBed.inject(LocalizationService).switchLanguage(
      LanguageCode.Japanese,
    );
    fixture.detectChanges();
    expect(
      fixture.nativeElement
        .querySelector("section")
        ?.getAttribute("aria-label"),
    ).toBe("コロニーの財務");
    expect(text("[data-financial-summary]")).toContain("クレジット · 総残高:");
    expect(text("[data-financial-deficit]")).toContain("定期収支が赤字");
  });
});

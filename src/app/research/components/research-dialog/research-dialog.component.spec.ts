import { ComponentFixture, TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TranslateService } from '@ngx-translate/core';
import { of } from 'rxjs';
import ru from '../../../../../public/assets/i18n/ru.json';
import en from '../../../../../public/assets/i18n/en.json';
import ja from '../../../../../public/assets/i18n/ja.json';
import { LanguageCode } from '../../../localization/models/enum/language-code';
import { GameSessionService } from '../../../game-session/services/game-session.service';
import { LocalizationService } from '../../../localization/services/localization.service';
import { ResearchDialogComponent } from './research-dialog.component';

function lookup(source: unknown, path: string): string | undefined {
  const value = path.split('.').reduce<unknown>((current, part) =>
    current && typeof current === 'object' ? (current as Record<string, unknown>)[part] : undefined, source);
  return typeof value === 'string' ? value : undefined;
}

describe('ResearchDialogComponent', () => {
  let fixture: ComponentFixture<ResearchDialogComponent>;
  let activeLanguage: LanguageCode;
  let originalShowModal: PropertyDescriptor | undefined;
  let originalClose: PropertyDescriptor | undefined;

  beforeEach(async () => {
    activeLanguage = LanguageCode.Russian;
    originalShowModal = Object.getOwnPropertyDescriptor(HTMLDialogElement.prototype, 'showModal');
    originalClose = Object.getOwnPropertyDescriptor(HTMLDialogElement.prototype, 'close');
    Object.defineProperty(HTMLDialogElement.prototype, 'showModal', {
      configurable: true, value: vi.fn(function (this: HTMLDialogElement) { this.setAttribute('open', ''); }),
    });
    Object.defineProperty(HTMLDialogElement.prototype, 'close', {
      configurable: true, value: vi.fn(function (this: HTMLDialogElement) { this.removeAttribute('open'); }),
    });
    const game = {
      laboratories: () => [],
      research: () => ({ completed: ['water-recycling'], projects: [] }),
      paused: () => false,
      startResearch: vi.fn(),
    };
    await TestBed.configureTestingModule({
      imports: [ResearchDialogComponent],
      providers: [
        { provide: GameSessionService, useValue: game },
        {
          provide: TranslateService,
          useValue: {
            addLangs: vi.fn(),
            use: vi.fn((language: LanguageCode) => { activeLanguage = language; return of({}); }),
            instant: vi.fn((key: string) => lookup(
              activeLanguage === LanguageCode.Russian ? ru : activeLanguage === LanguageCode.English ? en : ja, key,
            ) ?? key),
          },
        },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(ResearchDialogComponent);
    fixture.detectChanges();
  });

  afterEach(() => {
    TestBed.resetTestingModule();
    vi.restoreAllMocks();
    if (originalShowModal) Object.defineProperty(HTMLDialogElement.prototype, 'showModal', originalShowModal);
    else Reflect.deleteProperty(HTMLDialogElement.prototype, 'showModal');
    if (originalClose) Object.defineProperty(HTMLDialogElement.prototype, 'close', originalClose);
    else Reflect.deleteProperty(HTMLDialogElement.prototype, 'close');
  });

  it('updates labels on the existing dialog and keeps completion styling language independent', async () => {
    const root = fixture.nativeElement as HTMLElement;
    const completedNode = root.querySelector('.node.done');
    expect(completedNode).not.toBeNull();
    expect(completedNode?.textContent).toContain('Изучено');
    const dialog = root.querySelector('dialog');

    for (const [language, expectedTitle, expectedState] of [
      [LanguageCode.English, 'Technology Tree', 'Researched'],
      [LanguageCode.Japanese, '技術ツリー', '研究済み'],
      [LanguageCode.Russian, 'Дерево технологий', 'Изучено'],
    ] as const) {
      await TestBed.inject(LocalizationService).switchLanguage(language);
      fixture.detectChanges();
      expect(root.querySelector('#research-title')?.textContent).toBe(expectedTitle);
      expect(root.querySelector('.node.done')).toBe(completedNode);
      expect(completedNode?.textContent).toContain(expectedState);
      expect(root.querySelector('dialog')).toBe(dialog);
    }
  });
});

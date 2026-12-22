import { TestBed } from '@angular/core/testing';
import { TranslateService } from '@ngx-translate/core';
import { Subject, of, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { LanguageCode } from '../models/enum/language-code';
import { LANGUAGE_STORAGE_KEY, LocalizationService } from './localization.service';

describe('LocalizationService', () => {
  let translateUse: ReturnType<typeof vi.fn>;
  let translate: {
    addLangs: ReturnType<typeof vi.fn>;
    use: ReturnType<typeof vi.fn>;
  };

  beforeEach(() => {
    localStorage.clear();
    document.documentElement.lang = 'en';
    translateUse = vi.fn((language: string) => of({}));
    translate = {
      addLangs: vi.fn(),
      use: translateUse,
    };

    TestBed.configureTestingModule({
      providers: [
        LocalizationService,
        { provide: TranslateService, useValue: translate },
      ],
    });

    vi.stubGlobal('navigator', { language: 'ru-RU', languages: ['ru-RU'] });
  });

  it('ignores an invalid stored language and uses browser language', async () => {
    localStorage.setItem(LANGUAGE_STORAGE_KEY, 'de');
    vi.stubGlobal('navigator', { language: 'ja-JP', languages: ['ja-JP'] });

    const service = TestBed.inject(LocalizationService);
    await service.initialize();

    expect(service.getCurrentLanguage()).toBe(LanguageCode.Japanese);
    expect(localStorage.getItem(LANGUAGE_STORAGE_KEY)).toBeNull();
  });

  it('waits for the initial translation before initialization completes', async () => {
    const initial = new Subject<object>();
    translateUse.mockReturnValue(initial);
    const service = TestBed.inject(LocalizationService);

    let initialized = false;
    const initialization = service.initialize().then((result) => {
      initialized = true;
      return result;
    });

    await Promise.resolve();
    expect(initialized).toBe(false);

    initial.next({});
    initial.complete();

    await expect(initialization).resolves.toBe(true);
    expect(initialized).toBe(true);
  });

  it('does not fail when localStorage is unavailable', async () => {
    const storageSpy = vi.spyOn(window, 'localStorage', 'get').mockImplementation(() => {
      throw new Error('localStorage unavailable');
    });
    vi.stubGlobal('navigator', { language: 'en-GB', languages: ['en-GB'] });

    try {
      const service = TestBed.inject(LocalizationService);
      await expect(service.initialize()).resolves.toBe(true);
      await expect(service.switchLanguage(LanguageCode.Japanese)).resolves.toBe(true);

      expect(service.getCurrentLanguage()).toBe(LanguageCode.Japanese);
      expect(document.documentElement.lang).toBe(LanguageCode.Japanese);
    } finally {
      storageSpy.mockRestore();
    }
  });

  it('prioritizes a supported saved language over browser language', async () => {
    localStorage.setItem(LANGUAGE_STORAGE_KEY, LanguageCode.Japanese);
    vi.stubGlobal('navigator', { language: 'en-US', languages: ['en-US'] });

    const service = TestBed.inject(LocalizationService);
    await service.initialize();

    expect(service.getCurrentLanguage()).toBe(LanguageCode.Japanese);
    expect(document.documentElement.lang).toBe(LanguageCode.Japanese);
  });

  it('maps supported regional browser languages and falls back to Russian', async () => {
    vi.stubGlobal('navigator', { language: 'ja-JP', languages: ['ja-JP'] });
    const japaneseService = TestBed.inject(LocalizationService);
    await japaneseService.initialize();
    expect(japaneseService.getCurrentLanguage()).toBe(LanguageCode.Japanese);

    TestBed.resetTestingModule();
    localStorage.clear();
    vi.stubGlobal('navigator', { language: 'de-DE', languages: ['de-DE'] });
    TestBed.configureTestingModule({
      providers: [
        LocalizationService,
        { provide: TranslateService, useValue: translate },
      ],
    });

    const fallbackService = TestBed.inject(LocalizationService);
    await fallbackService.initialize();
    expect(fallbackService.getCurrentLanguage()).toBe(LanguageCode.Russian);
  });

  it('switches language and stores the separate language choice', async () => {
    const service = TestBed.inject(LocalizationService);

    await service.switchLanguage(LanguageCode.English);

    expect(service.getCurrentLanguage()).toBe(LanguageCode.English);
    expect(localStorage.getItem(LANGUAGE_STORAGE_KEY)).toBe(LanguageCode.English);
    expect(document.documentElement.lang).toBe(LanguageCode.English);
  });

  it('falls back to Russian when the selected language fails to load', async () => {
    translateUse.mockImplementation((language: string) =>
      language === LanguageCode.Japanese
        ? throwError(() => new Error('missing translation'))
        : of({}),
    );
    const service = TestBed.inject(LocalizationService);

    const switched = await service.switchLanguage(LanguageCode.Japanese);

    expect(switched).toBe(false);
    expect(service.getCurrentLanguage()).toBe(LanguageCode.Russian);
    expect(localStorage.getItem(LANGUAGE_STORAGE_KEY)).toBe(LanguageCode.Russian);
    expect(document.documentElement.lang).toBe(LanguageCode.Russian);
  });

  it('keeps the latest language when two switches finish out of order', async () => {
    const english = new Subject<object>();
    const japanese = new Subject<object>();
    translateUse.mockImplementation((language: string) =>
      language === LanguageCode.English ? english : japanese,
    );
    const service = TestBed.inject(LocalizationService);

    const englishSwitch = service.switchLanguage(LanguageCode.English);
    const japaneseSwitch = service.switchLanguage(LanguageCode.Japanese);

    japanese.next({});
    japanese.complete();
    english.next({});
    english.complete();

    await Promise.all([englishSwitch, japaneseSwitch]);

    expect(service.getCurrentLanguage()).toBe(LanguageCode.Japanese);
    expect(localStorage.getItem(LANGUAGE_STORAGE_KEY)).toBe(LanguageCode.Japanese);
    expect(document.documentElement.lang).toBe(LanguageCode.Japanese);
  });

  it('ignores an error from a stale request and does not fall back over a newer choice', async () => {
    const english = new Subject<object>();
    const japanese = new Subject<object>();
    translateUse.mockImplementation((language: string) =>
      language === LanguageCode.English ? english : japanese,
    );
    const service = TestBed.inject(LocalizationService);

    const englishSwitch = service.switchLanguage(LanguageCode.English);
    const japaneseSwitch = service.switchLanguage(LanguageCode.Japanese);
    japanese.next({});
    japanese.complete();
    english.error(new Error('stale request failed'));

    await Promise.all([englishSwitch, japaneseSwitch]);

    expect(service.getCurrentLanguage()).toBe(LanguageCode.Japanese);
    expect(localStorage.getItem(LANGUAGE_STORAGE_KEY)).toBe(LanguageCode.Japanese);
    expect(document.documentElement.lang).toBe(LanguageCode.Japanese);
  });
});

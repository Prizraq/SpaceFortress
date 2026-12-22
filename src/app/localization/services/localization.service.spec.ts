import { TestBed } from '@angular/core/testing';
import { TranslateService } from '@ngx-translate/core';
import { of, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { LANGUAGE_STORAGE_KEY, LocalizationService } from './localization.service';
import { LanguageCode } from '../models/enum/language-code';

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
  });

  it('uses a saved language before browser detection', () => {
    localStorage.setItem(LANGUAGE_STORAGE_KEY, 'ja');
    vi.stubGlobal('navigator', { language: 'en-US', languages: ['en-US'] });

    const service = TestBed.inject(LocalizationService);

    expect(service.getCurrentLanguage()).toBe('ja');
    expect(document.documentElement.lang).toBe('ja');
  });

  it('maps regional browser languages to supported language codes', () => {
    vi.stubGlobal('navigator', { language: 'ja-JP', languages: ['ja-JP'] });

    const service = TestBed.inject(LocalizationService);

    expect(service.getCurrentLanguage()).toBe('ja');
  });

  it('falls back to Russian for unsupported browser languages', () => {
    vi.stubGlobal('navigator', { language: 'de-DE', languages: ['de-DE'] });

    const service = TestBed.inject(LocalizationService);

    expect(service.getCurrentLanguage()).toBe('ru');
  });

  it('switches language and stores the separate language choice', async () => {
    vi.stubGlobal('navigator', { language: 'ru-RU', languages: ['ru-RU'] });
    const service = TestBed.inject(LocalizationService);

    await service.switchLanguage(LanguageCode.English);

    expect(service.getCurrentLanguage()).toBe('en');
    expect(localStorage.getItem(LANGUAGE_STORAGE_KEY)).toBe('en');
    expect(document.documentElement.lang).toBe('en');
  });

  it('falls back to Russian if the requested translation cannot load', async () => {
    vi.stubGlobal('navigator', { language: 'ru-RU', languages: ['ru-RU'] });
    translateUse.mockImplementation((language: string) =>
      language === LanguageCode.Japanese
        ? throwError(() => new Error('missing translation'))
        : of({}),
    );
    const service = TestBed.inject(LocalizationService);

    const switched = await service.switchLanguage(LanguageCode.Japanese);

    expect(switched).toBe(false);
    expect(service.getCurrentLanguage()).toBe('ru');
    expect(localStorage.getItem(LANGUAGE_STORAGE_KEY)).toBe('ru');
    expect(document.documentElement.lang).toBe('ru');
  });
});

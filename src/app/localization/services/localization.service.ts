import { Injectable, Signal, inject, signal } from '@angular/core';
import { TranslateService } from '@ngx-translate/core';
import { LanguageCode } from '../models/enum/language-code';
import { LanguageDefinition } from '../models/interface/language-definition';

export const LANGUAGE_STORAGE_KEY = 'spacefortress.language';

@Injectable({ providedIn: 'root' })
export class LocalizationService {
  readonly languages: readonly LanguageDefinition[] = [
    { code: LanguageCode.Russian, nameKey: 'localization.ru' },
    { code: LanguageCode.English, nameKey: 'localization.en' },
    { code: LanguageCode.Japanese, nameKey: 'localization.ja' },
  ];

  readonly currentLanguage: Signal<LanguageCode>;
  readonly isLoading: Signal<boolean>;

  private readonly translate = inject(TranslateService);
  private readonly loading = signal(false);
  private readonly current = signal<LanguageCode>(LanguageCode.Russian);

  constructor() {
    this.isLoading = this.loading.asReadonly();
    this.currentLanguage = this.current.asReadonly();
    this.translate.addLangs(this.languages.map(({ code }) => code));

    const initialLanguage = this.readStoredLanguage() ?? this.detectBrowserLanguage();
    void this.switchLanguage(initialLanguage);
  }

  getCurrentLanguage(): LanguageCode {
    return this.current();
  }

  switchLanguage(language: LanguageCode): Promise<boolean> {
    if (!this.isSupported(language)) {
      language = LanguageCode.Russian;
    }

    this.loading.set(true);
    return new Promise((resolve) => {
      this.translate.use(language).subscribe({
        next: () => {
          this.current.set(language);
          document.documentElement.lang = language;
          this.saveLanguage(language);
          this.loading.set(false);
          resolve(true);
        },
        error: () => {
          this.loading.set(false);
          this.translate.use(LanguageCode.Russian).subscribe({
            next: () => {
              this.current.set(LanguageCode.Russian);
              document.documentElement.lang = LanguageCode.Russian;
              this.saveLanguage(LanguageCode.Russian);
              resolve(false);
            },
            error: (fallbackError) => {
              console.error('Failed to load the Russian fallback translations.', fallbackError);
              resolve(false);
            },
          });
        },
      });
    });
  }

  private isSupported(language: string): language is LanguageCode {
    return Object.values(LanguageCode).includes(language as LanguageCode);
  }

  private readStoredLanguage(): LanguageCode | null {
    try {
      const saved = window.localStorage.getItem(LANGUAGE_STORAGE_KEY);
      return saved && this.isSupported(saved) ? saved : null;
    } catch {
      return null;
    }
  }

  private detectBrowserLanguage(): LanguageCode {
    try {
      const browserLanguages = navigator.languages?.length
        ? navigator.languages
        : [navigator.language];

      for (const browserLanguage of browserLanguages) {
        const code = browserLanguage.trim().toLowerCase().split(/[-_]/)[0];
        if (this.isSupported(code)) return code;
      }
    } catch {
      // Localized fallback is used when browser language data is unavailable.
    }
    return LanguageCode.Russian;
  }

  private saveLanguage(language: LanguageCode): void {
    try {
      window.localStorage.setItem(LANGUAGE_STORAGE_KEY, language);
    } catch {
      // Language switching remains usable in memory when storage is unavailable.
    }
  }
}

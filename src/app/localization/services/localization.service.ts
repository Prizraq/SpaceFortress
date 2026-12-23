import { Injectable, Signal, inject, signal } from '@angular/core';
import { TranslateService } from '@ngx-translate/core';
import { Subscription } from 'rxjs';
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

  private readonly ngxTranslate = inject(TranslateService, { optional: true });
  private readonly loading = signal(false);
  private readonly current = signal<LanguageCode>(LanguageCode.Russian);
  private requestSequence = 0;
  private activeSubscription: Subscription | null = null;
  private cancelActiveRequest: (() => void) | null = null;

  constructor() {
    this.isLoading = this.loading.asReadonly();
    this.currentLanguage = this.current.asReadonly();
    this.ngxTranslate?.addLangs(this.languages.map(({ code }) => code));
  }

  initialize(): Promise<boolean> {
    const initialLanguage = this.readStoredLanguage() ?? this.detectBrowserLanguage();
    return this.switchLanguageInternal(initialLanguage, false);
  }

  getCurrentLanguage(): LanguageCode {
    return this.current();
  }

  translate(key: string, params?: Record<string, unknown>): string {
    this.current();
    if (!this.ngxTranslate) return key;
    const translation = this.ngxTranslate.instant(key, params);
    return typeof translation === 'string' ? translation : key;
  }

  switchLanguage(language: LanguageCode): Promise<boolean> {
    return this.switchLanguageInternal(language, true);
  }

  private switchLanguageInternal(language: LanguageCode, saveSelection: boolean): Promise<boolean> {
    if (!this.isSupported(language)) {
      language = LanguageCode.Russian;
    }

    const requestId = ++this.requestSequence;
    this.cancelActiveRequest?.();
    this.activeSubscription?.unsubscribe();
    this.loading.set(true);

    const ngxTranslate = this.ngxTranslate;
    if (!ngxTranslate) {
      this.current.set(language);
      document.documentElement.lang = language;
      if (saveSelection) this.saveLanguage(language);
      this.loading.set(false);
      return Promise.resolve(true);
    }

    return new Promise((resolve) => {
      let settled = false;
      const settle = (result: boolean): void => {
        if (settled) return;
        settled = true;
        if (requestId === this.requestSequence) {
          this.cancelActiveRequest = null;
        }
        resolve(result);
      };

      this.cancelActiveRequest = () => {
        this.activeSubscription?.unsubscribe();
        settle(false);
      };

      this.activeSubscription = ngxTranslate.use(language).subscribe({
        next: () => {
          if (requestId !== this.requestSequence) {
            settle(false);
            return;
          }
          this.current.set(language);
          document.documentElement.lang = language;
          if (saveSelection) this.saveLanguage(language);
          this.loading.set(false);
          settle(true);
        },
        error: () => {
          if (requestId !== this.requestSequence) {
            settle(false);
            return;
          }

          this.activeSubscription = ngxTranslate.use(LanguageCode.Russian).subscribe({
            next: () => {
              if (requestId !== this.requestSequence) {
                settle(false);
                return;
              }
              this.current.set(LanguageCode.Russian);
              document.documentElement.lang = LanguageCode.Russian;
              if (saveSelection) this.saveLanguage(LanguageCode.Russian);
              this.loading.set(false);
              settle(false);
            },
            error: (fallbackError) => {
              if (requestId !== this.requestSequence) {
                settle(false);
                return;
              }
              this.loading.set(false);
              console.error('Failed to load the Russian fallback translations.', fallbackError);
              settle(false);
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
      if (saved && this.isSupported(saved)) return saved;
      if (saved !== null) window.localStorage.removeItem(LANGUAGE_STORAGE_KEY);
      return null;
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

import { Injectable, inject } from '@angular/core';
import { LocalizationService } from './localization.service';
import { formatCredits } from '../../game-session/helpers/format-credits';
import { formatEnergy } from '../../planet/helpers/format-energy';

export interface NumberFormatterFacade {
  format(value: number | bigint): string;
}

@Injectable({ providedIn: 'root' })
export class NumberFormattingService {
  private readonly localization = inject(LocalizationService);
  private readonly formatters = new Map<string, Intl.NumberFormat>();

  formatter(options: Intl.NumberFormatOptions = {}): NumberFormatterFacade {
    return { format: (value) => this.format(value, options) };
  }

  format(value: number | bigint, options: Intl.NumberFormatOptions = {}): string {
    return this.getFormatter(options).format(value);
  }

  credits(wholeCredits: number, creditRemainder: number): string {
    return formatCredits(wholeCredits, creditRemainder, this.locale());
  }

  energy(units: bigint, balance = false, fractionDigits: 0 | 2 = 2): string {
    return formatEnergy(units, balance, fractionDigits, this.locale());
  }

  energyFormatter(): (units: bigint, balance?: boolean, fractionDigits?: 0 | 2) => string {
    return (units, balance = false, fractionDigits = 2) => this.energy(units, balance, fractionDigits);
  }

  private getFormatter(options: Intl.NumberFormatOptions): Intl.NumberFormat {
    const locale = this.locale();
    const key = `${locale}:${JSON.stringify(options)}`;
    let formatter = this.formatters.get(key);
    if (!formatter) {
      formatter = new Intl.NumberFormat(locale, options);
      this.formatters.set(key, formatter);
    }
    return formatter;
  }

  private locale(): string {
    switch (this.localization.currentLanguage()) {
      case 'en': return 'en-US';
      case 'ja': return 'ja-JP';
      default: return 'ru-RU';
    }
  }
}

import { Component, inject } from '@angular/core';
import { LanguageCode } from '../../models/enum/language-code';
import { LocalizationService } from '../../services/localization.service';

@Component({
  selector: 'app-language-switcher',
  templateUrl: './language-switcher.component.html',
  styleUrl: './language-switcher.component.scss',
})
export class LanguageSwitcherComponent {
  readonly localization = inject(LocalizationService);

  selectLanguage(code: LanguageCode): void {
    void this.localization.switchLanguage(code);
  }
}

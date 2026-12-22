import { Component, inject } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { LanguageCode } from '../../models/enum/language-code';
import { LocalizationService } from '../../services/localization.service';

@Component({
  selector: 'app-language-switcher',
  imports: [TranslatePipe],
  templateUrl: './language-switcher.component.html',
  styleUrl: './language-switcher.component.scss',
})
export class LanguageSwitcherComponent {
  readonly localization = inject(LocalizationService);

  selectLanguage(code: LanguageCode): void {
    void this.localization.switchLanguage(code);
  }
}

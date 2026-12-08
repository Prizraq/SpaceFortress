import { Component, ElementRef, effect, inject, input } from '@angular/core';
import { createElement } from 'lucide';
import { GAME_ICONS } from '../../models/class/game-icon-constants';

export type GameIconName = keyof typeof GAME_ICONS;

@Component({
 selector: 'app-game-icon',
 standalone: true,
 template: '',
 styles:
   ':host { display: inline-flex; width: 18px; height: 18px; flex: 0 0 18px; vertical-align: middle; }',
})
export class GameIconComponent {
 readonly name = input.required<GameIconName>();
 private readonly element = inject<ElementRef<HTMLElement>>(ElementRef);

 constructor() {
   effect(() => {
     this.element.nativeElement.replaceChildren(
       createElement(GAME_ICONS[this.name()], {
         width: 18,
         height: 18,
         'stroke-width': 1.6,
         'aria-hidden': 'true',
       }),
     );
   });
 }
}

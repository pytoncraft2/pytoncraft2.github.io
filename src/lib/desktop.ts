/**
 * Mode ordinateur : dock à gauche, sections empilées, frise animée. Téléphones et tablettes
 * (même en paysage) ont le mode mobile. Le CSS répète cette condition, et son contraire exact :
 * `not all and (min-width: 64rem) and (pointer: fine)`.
 */
export const desktopQuery = '(min-width: 64rem) and (pointer: fine)';

/**
 * One wrong binding per component. Each must fail strict template type
 * checking with the message the template-type test expects for it.
 */
import { Component } from "@angular/core";

import { YieldWidgetDirective } from "../../src/public-api";

@Component({
  selector: "app-wrong-layout",
  imports: [YieldWidgetDirective],
  template: `<yield-widget apiKey="key" layout="sidebar" />`,
})
export class WrongLayout {}

@Component({
  selector: "app-missing-api-key",
  imports: [YieldWidgetDirective],
  template: `<yield-widget layout="dashboard" />`,
})
export class MissingApiKey {}

@Component({
  selector: "app-wrong-api-key",
  imports: [YieldWidgetDirective],
  template: `<yield-widget [apiKey]="42" />`,
})
export class WrongApiKey {}

@Component({
  selector: "app-unknown-input",
  imports: [YieldWidgetDirective],
  template: `<yield-widget apiKey="key" [notAField]="true" />`,
})
export class UnknownInput {}

@Component({
  selector: "app-wrong-detail",
  imports: [YieldWidgetDirective],
  template: `<yield-widget apiKey="key" (chainState)="takeText($event)" />`,
})
export class WrongDetail {
  takeText(text: string) {
    return text;
  }
}

@Component({
  selector: "app-wrong-help",
  imports: [YieldWidgetDirective],
  template: `
    <yield-widget #widget="yieldWidget" apiKey="key" />
    <button (click)="widget.openHelp('faq')">Help</button>
  `,
})
export class WrongHelp {}

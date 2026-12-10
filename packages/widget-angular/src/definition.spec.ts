/**
 * When `<yield-widget>` is defined. A server-rendered tag upgrades when the
 * element is defined and checks its configuration then, so the directive
 * defines it only after its inputs are set: before Angular hydrates the
 * tag, it is a bare element. Its own file, so no other test defines the
 * element first.
 */
import { Component } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { expect, it, vi } from "vitest";

import { YieldWidgetDirective } from "./yield-widget.directive";

@Component({
  imports: [YieldWidgetDirective],
  template: `<yield-widget apiKey="key" (configError)="configError($event)" />`,
})
class Host {
  readonly configError = vi.fn();
}

it("defines <yield-widget> once a directive has set its inputs, not on import", async () => {
  expect(customElements.get("yield-widget")).toBeUndefined();

  const fixture = TestBed.createComponent(Host);
  await fixture.whenStable();
  const element = fixture.nativeElement.querySelector("yield-widget");

  expect(element).toBeInstanceOf(customElements.get("yield-widget") ?? Error);
  expect(element.apiKey).toBe("key");
  await vi.waitFor(() => expect(element.shadowRoot).not.toBeNull());
  expect(fixture.componentInstance.configError).not.toHaveBeenCalled();
});

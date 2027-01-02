import assert from "node:assert/strict";
import { test } from "node:test";
import {
  ONBOARDING_AUTO_OPEN_KEY,
  defaultWorkspaceName,
  markOnboardingAutoOpened,
  readOnboardingAutoOpened,
  shouldAutoOpenOnboarding,
} from "./onboarding.ts";

test("öffnet nur bei completed === false und nicht übersprungen", () => {
  assert.equal(shouldAutoOpenOnboarding({ completed: false }, false), true);
  assert.equal(shouldAutoOpenOnboarding({ completed: false, skipped: false }, false), true);
  assert.equal(shouldAutoOpenOnboarding({ completed: true }, false), false);
  assert.equal(shouldAutoOpenOnboarding({ completed: false, skipped: true }, false), false);
  assert.equal(shouldAutoOpenOnboarding({ completed: false }, true), false, "in dieser Sitzung schon gezeigt");
});

test("versteht auch die Backend-Antwort (onboarding_completed/dismissed/auto_open)", () => {
  assert.equal(shouldAutoOpenOnboarding({ onboarding_completed: false, dismissed: false, auto_open: true }, false), true);
  assert.equal(shouldAutoOpenOnboarding({ onboarding_completed: true, dismissed: false }, false), false);
  assert.equal(shouldAutoOpenOnboarding({ onboarding_completed: false, dismissed: true }, false), false);
  assert.equal(
    shouldAutoOpenOnboarding({ onboarding_completed: false, dismissed: false, auto_open: false }, false),
    false,
    "Demo-Modus sperrt den Wizard",
  );
});

test("ignoriert kaputte oder unvollständige Antworten", () => {
  assert.equal(shouldAutoOpenOnboarding(null, false), false);
  assert.equal(shouldAutoOpenOnboarding("kaputt", false), false);
  assert.equal(shouldAutoOpenOnboarding([], false), false);
  assert.equal(shouldAutoOpenOnboarding({}, false), false);
  assert.equal(shouldAutoOpenOnboarding({ completed: "false" }, false), false);
});

test("sessionStorage-Merker verhindert erneutes Öffnen im selben Tab", () => {
  const store = new Map<string, string>();
  const storage = {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => void store.set(key, value),
  };
  assert.equal(readOnboardingAutoOpened(storage), false);
  markOnboardingAutoOpened(storage);
  assert.equal(store.get(ONBOARDING_AUTO_OPEN_KEY), "1");
  assert.equal(readOnboardingAutoOpened(storage), true);
  assert.equal(shouldAutoOpenOnboarding({ completed: false }, readOnboardingAutoOpened(storage)), false);
});

test("defekter Speicher wirft nicht", () => {
  const broken = {
    getItem: () => {
      throw new Error("blockiert");
    },
    setItem: () => {
      throw new Error("blockiert");
    },
  };
  assert.equal(readOnboardingAutoOpened(broken), false);
  assert.doesNotThrow(() => markOnboardingAutoOpened(broken));
});

test("Standard-Workspace-Name je Sprache", () => {
  assert.equal(defaultWorkspaceName("de"), "Mein Archon");
  assert.equal(defaultWorkspaceName("de-DE"), "Mein Archon");
  assert.equal(defaultWorkspaceName("en"), "My Archon");
  assert.equal(defaultWorkspaceName("EN"), "My Archon");
});

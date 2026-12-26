import { expect, test } from "vitest";
import { DAY } from "./dates";
import { hasPro, isTrialOver, NO_PLANS, proTrialEnd, TRIAL_DAYS, type Plans } from "./plans";

const NOW = Date.UTC(2026, 11, 24);

test("the free days open everything and close by themselves", () => {
  const plans: Plans = { ...NO_PLANS, proTrialAt: NOW };
  expect([hasPro(plans, NOW), proTrialEnd(plans, NOW)]).toEqual([true, NOW + 7 * DAY]);
  expect([hasPro(plans, NOW + TRIAL_DAYS * DAY - 1), isTrialOver(plans, NOW + TRIAL_DAYS * DAY - 1)]).toEqual([true, false]);
  expect([hasPro(plans, NOW + TRIAL_DAYS * DAY), isTrialOver(plans, NOW + TRIAL_DAYS * DAY)]).toEqual([false, true]);
});

test("a period works until its end, a purchase forever", () => {
  const period: Plans = { ...NO_PLANS, proTrialAt: NOW - 30 * DAY, period: { endsAt: NOW + DAY, willRenew: false } };
  expect([hasPro(period, NOW), isTrialOver(period, NOW), hasPro(period, NOW + DAY)]).toEqual([true, false, false]);
  expect([hasPro({ ...period, pro: true }, NOW + 9999 * DAY), isTrialOver({ ...period, pro: true }, NOW + DAY)]).toEqual([true, false]);
});

test("nothing was started", () => expect([hasPro(NO_PLANS, NOW), isTrialOver(NO_PLANS, NOW)]).toEqual([false, false]));

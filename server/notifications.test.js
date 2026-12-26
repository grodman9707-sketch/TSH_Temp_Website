// Unit tests for the match-notification engine. Run: `node server/notifications.test.js`
// Uses the console dev-fallback (no EMAIL_API_KEY), so nothing is actually sent.
import { leagueChatDeliveries, matchChatDeliveries, runDueNotifications, statsActionDeliveries, statsAlertsFor } from "./notifications.js";

let failures = 0;
function check(name, cond) {
  if (cond) {
    console.log(`  ok  - ${name}`);
  } else {
    failures++;
    console.error(`  FAIL - ${name}`);
  }
}

// Express a London wall-clock date/time for a given instant, matching how the
// engine interprets fixture.date / fixture.time.
function londonParts(instant) {
  const dtf = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/London",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
  const p = {};
  for (const x of dtf.formatToParts(instant)) p[x.type] = x.value;
  return { date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour === "24" ? "00" : p.hour}:${p.minute}` };
}

const now = new Date("2026-08-20T12:00:00Z");
const stamped = { newHomeAt: "seen", newAwayAt: "seen", weekHomeAt: "seen", weekAwayAt: "seen", remind30At: null };
// Suppress the scheduled-alert so weekly/reminder-focused fixtures stay isolated.
const noNew = { newHomeAt: "seen", newAwayAt: "seen", weekHomeAt: null, weekAwayAt: null, remind30At: null };

const soon = londonParts(new Date(now.getTime() + 20 * 60000)); // +20 min
const later = londonParts(new Date(now.getTime() + 90 * 60000)); // +90 min
const in2days = londonParts(new Date(now.getTime() + 2 * 86400000)).date;
const nextMonth = londonParts(new Date(now.getTime() + 40 * 86400000)).date;

const db = {
  leagues: [{ id: 1, name: "League 1" }],
  users: [
    { id: 1, name: "A", email: "a@x.com", notifyPrefs: { email: true } },
    { id: 2, name: "B", email: "b@x.com", notifyPrefs: { email: true } },
    { id: 3, name: "C", email: "c@x.com", notifyPrefs: { email: true } },
    { id: 4, name: "D", email: "d@x.com", notifyPrefs: { email: true } },
    { id: 5, name: "E", email: "e@x.com", notifyPrefs: { email: true } },
    { id: 6, name: "F", email: "f@x.com", notifyPrefs: { email: true } },
    { id: 7, name: "G-optout", email: "g@x.com", notifyPrefs: { email: false } },
    { id: 8, name: "H", email: "h@x.com", notifyPrefs: { email: true } },
  ],
  fixtures: [
    // F1: match in 2 days -> weekly for both, no reminder (not agreed).
    { id: 1, leagueId: 1, week: 3, homeId: 1, awayId: 2, status: "scheduled", scheduleStatus: null, date: in2days, time: "", notify: { ...noNew } },
    // F2: agreed, starts in 20 min -> reminder for both (weekly already sent).
    { id: 2, leagueId: 1, week: 3, homeId: 3, awayId: 4, status: "scheduled", scheduleStatus: "agreed", date: soon.date, time: soon.time, notify: { ...stamped } },
    // F3: agreed, starts in 90 min -> nothing yet (weekly already sent).
    { id: 3, leagueId: 1, week: 3, homeId: 5, awayId: 6, status: "scheduled", scheduleStatus: "agreed", date: later.date, time: later.time, notify: { ...stamped } },
    // F4: played -> nothing.
    { id: 4, leagueId: 1, week: 2, homeId: 1, awayId: 3, status: "played", scheduleStatus: "agreed", date: soon.date, time: soon.time },
    // F5: match in 3 days, one player opted out -> weekly for H only.
    { id: 5, leagueId: 1, week: 3, homeId: 7, awayId: 8, status: "scheduled", scheduleStatus: null, date: in2days, time: "", notify: { ...noNew } },
    // F6: match next month -> outside the 7-day window, nothing.
    { id: 6, leagueId: 1, week: 8, homeId: 1, awayId: 5, status: "scheduled", scheduleStatus: null, date: nextMonth, time: "", notify: { ...noNew } },
    // F7: brand-new fixture in the current week -> "scheduled" alert to both.
    { id: 7, leagueId: 1, week: 3, homeId: 1, awayId: 2, status: "scheduled", scheduleStatus: null, date: in2days, weekStart: in2days, notify: { newHomeAt: null, newAwayAt: null, weekHomeAt: "seen", weekAwayAt: "seen", remind30At: null } },
    // F8: unreleased future week -> no emails until that Sunday 00:00 GMT.
    { id: 8, leagueId: 1, week: 9, homeId: 1, awayId: 2, status: "scheduled", scheduleStatus: null, date: nextMonth, weekStart: nextMonth, notify: { newHomeAt: null, newAwayAt: null, weekHomeAt: null, weekAwayAt: null, remind30At: null } },
  ],
};

console.log("Run 1 (first pass):");
const r1 = runDueNotifications(db, now);
const weekly = r1.outbox.filter((m) => m.type === "weekly");
const reminders = r1.outbox.filter((m) => m.type === "reminder");

const scheduled = r1.outbox.filter((m) => m.type === "new_match");
check("brand-new fixture sends a 'scheduled' alert to both players", scheduled.filter((m) => m.fixtureId === 7).length === 2);
check("unreleased future week does not send a scheduled alert", scheduled.filter((m) => m.fixtureId === 8).length === 0);
check("unreleased future week does not stamp notify markers", !db.fixtures[7].notify.newHomeAt && !db.fixtures[7].notify.newAwayAt);
check("no 'scheduled' alert for fixtures already marked as seen", scheduled.filter((m) => m.fixtureId !== 7).length === 0);
check("2 weekly emails for the in-2-days match", weekly.filter((m) => m.fixtureId === 1).length === 2);
check("2 reminder emails for the match starting in 20 min", reminders.filter((m) => m.fixtureId === 2).length === 2);
check("no emails for the match 90 min away", r1.outbox.filter((m) => m.fixtureId === 3).length === 0);
check("no emails for the played match", r1.outbox.filter((m) => m.fixtureId === 4).length === 0);
check("opted-out player gets no email, opted-in partner does", r1.outbox.filter((m) => m.fixtureId === 5).length === 1 && r1.outbox.some((m) => m.fixtureId === 5 && m.to === "h@x.com"));
check("no emails for the match a month out", r1.outbox.filter((m) => m.fixtureId === 6).length === 0);
check("db reported as changed", r1.changed === true);
check("opted-out fixture still stamped both weekly markers", db.fixtures[4].notify.weekHomeAt && db.fixtures[4].notify.weekAwayAt);
check("reminder fixture stamped remind30At", !!db.fixtures[1].notify.remind30At);

console.log("Run 2 (dedupe, same time):");
const r2 = runDueNotifications(db, now);
check("no duplicate emails on second pass", r2.outbox.length === 0);
check("db not changed on second pass", r2.changed === false);

console.log("Run 3 (F3 now within 30 min):");
const r3 = runDueNotifications(db, new Date(now.getTime() + 65 * 60000)); // 90 - 65 = 25 min to F3
check("F3 now sends 2 reminders as it enters the window", r3.outbox.filter((m) => m.fixtureId === 3 && m.type === "reminder").length === 2);

console.log("Channels (email, SMS, push) share one stamp:");
const channelNow = new Date("2026-08-20T12:00:00Z");
const kickoff = new Date(channelNow.getTime() + 20 * 60000);
const sub = {
  endpoint: "https://push.example.test/sub/1",
  keys: { p256dh: "p256", auth: "auth" },
  createdAt: "2026-08-01T00:00:00.000Z",
};
const verified = "2026-08-01T00:00:00.000Z";
const channelDb = {
  leagues: [{ id: 1, name: "League 1" }],
  users: [
    { id: 1, name: "All", email: "all@x.com", timezone: "America/New_York", phone: "+447911123456", phoneVerifiedAt: verified, notifyPrefs: { email: true, sms: true, push: true }, pushSubscriptions: [sub] },
    { id: 2, name: "SmsOnly", email: "sms@x.com", phone: "+447911123457", phoneVerifiedAt: verified, notifyPrefs: { email: false, sms: true, push: false }, pushSubscriptions: [sub] },
    { id: 3, name: "Unverified", email: "uv@x.com", phone: "+447911123458", phoneVerifiedAt: null, notifyPrefs: { email: false, sms: true, push: false } },
    { id: 4, name: "PushOff", email: "poff@x.com", notifyPrefs: { email: false, sms: false, push: false }, pushSubscriptions: [sub] },
  ],
  fixtures: [
    { id: 21, leagueId: 1, week: 4, homeId: 1, awayId: 2, status: "scheduled", date: "2026-10-01", weekStart: "2026-08-16", notify: { newHomeAt: null, newAwayAt: null, weekHomeAt: "seen", weekAwayAt: "seen", remind30At: "seen" } },
    { id: 22, leagueId: 1, week: 4, homeId: 3, awayId: 4, status: "scheduled", date: "2026-10-01", weekStart: "2026-08-16", notify: { newHomeAt: null, newAwayAt: null, weekHomeAt: "seen", weekAwayAt: "seen", remind30At: "seen" } },
    { id: 23, leagueId: 1, week: 4, homeId: 1, awayId: 2, status: "scheduled", scheduleStatus: "agreed", startAt: kickoff.toISOString(), date: "2026-08-20", time: "13:00", notify: { newHomeAt: "seen", newAwayAt: "seen", weekHomeAt: "seen", weekAwayAt: "seen", remind30At: null } },
  ],
};
const channels = runDueNotifications(channelDb, channelNow);
const f21 = channels.outbox.filter((m) => m.fixtureId === 21);
check("verified player with every channel gets email, SMS, and push for one new match", f21.filter((m) => m.userId === 1 && m.channel === "email").length === 1 && f21.filter((m) => m.userId === 1 && m.channel === "sms").length === 1 && f21.filter((m) => m.userId === 1 && m.channel === "push").length === 1);
check("email-off SMS-on player gets SMS only", f21.filter((m) => m.userId === 2).length === 1 && f21.some((m) => m.userId === 2 && m.channel === "sms" && m.to === "+447911123457"));
check("new-match SMS names the opponent and points at My Matches", f21.some((m) => m.userId === 2 && m.channel === "sms" && m.body.includes("All") && m.body.includes("League 1") && m.body.includes("Week 4") && m.body.includes("My Matches") && m.body.length <= 300));
check("push payload has a title, body, and url", f21.some((m) => m.userId === 1 && m.channel === "push" && m.payload.title && m.payload.body.includes("SmsOnly") && m.payload.url === "/my-matches"));
const f22 = channels.outbox.filter((m) => m.fixtureId === 22);
check("unverified phone gets no SMS", f22.every((m) => m.channel !== "sms") && !f22.some((m) => m.userId === 3));
check("push turned off gets no push even with a saved subscription", !f22.some((m) => m.channel === "push" || m.userId === 4));
check("one event stamps both players even when a channel is skipped", channelDb.fixtures[0].notify.newHomeAt && channelDb.fixtures[0].notify.newAwayAt && channelDb.fixtures[1].notify.newHomeAt && channelDb.fixtures[1].notify.newAwayAt);
const again = runDueNotifications(channelDb, channelNow);
check("dedupe markers block a second send on every channel", again.outbox.length === 0 && again.changed === false);
const channelReminders = channels.outbox.filter((m) => m.fixtureId === 23);
const homeReminder = channelReminders.find((m) => m.userId === 1 && m.channel === "email");
const homeSms = channelReminders.find((m) => m.userId === 1 && m.channel === "sms");
const localWhen = new Intl.DateTimeFormat("en-GB", { timeZone: "America/New_York", weekday: "short", hour: "2-digit", minute: "2-digit", timeZoneName: "short" }).format(kickoff);
check("reminder SMS uses the recipient timezone, same label as the email", Boolean(homeReminder?.when) && homeReminder.when === localWhen && homeSms?.body.includes(localWhen));
check("reminder still reaches the SMS-only opponent", channelReminders.some((m) => m.userId === 2 && m.channel === "sms") && !channelReminders.some((m) => m.userId === 2 && m.channel === "email"));
check("second reminder pass does not send again", again.outbox.filter((m) => m.fixtureId === 23).length === 0);

const chatUser = { id: 9, name: "Pat", email: "pat@x.com", phone: "+447911123456", phoneVerifiedAt: verified, notifyPrefs: { email: false, sms: true, push: true }, pushSubscriptions: [sub] };
const chat = matchChatDeliveries(chatUser, { name: "Sam" }, { id: 9, week: 2 }, "League 1", "Tuesday at 8?");
check("arrange chat with email off still builds SMS and push", chat.length === 2 && chat.some((m) => m.channel === "sms" && m.body.includes("Sam") && m.body.includes("Tuesday at 8?")) && chat.some((m) => m.channel === "push" && m.payload.url === "/my-matches?fixture=9"));
const quiet = matchChatDeliveries({ id: 10, name: "Quiet", email: "q@x.com", notifyPrefs: { email: false, sms: false, push: false } }, { name: "Sam" }, { id: 9, week: 2 }, "League 1", "Hi");
check("arrange chat with every channel off queues nothing", quiet.length === 0);

const leagueChatUser = { id: 11, name: "Riley", email: "riley@x.com", phone: "+447911123456", phoneVerifiedAt: verified, notifyPrefs: { email: true, sms: true, push: true }, pushSubscriptions: [sub] };
const leagueChat = leagueChatDeliveries(leagueChatUser, { name: "Sam" }, { chatName: "Main chat", preview: "Hello league", tagged: false, url: "/main-chat", type: "main_chat" });
check(
  "a new Main chat message emails, texts, and alerts a member",
  leagueChat.length === 3 &&
    leagueChat.some((m) => m.channel === "email" && m.type === "main_chat" && m.subject.includes("New message in Main chat") && m.html.includes("Hello league")) &&
    leagueChat.some((m) => m.channel === "sms" && m.body.includes("Main chat") && m.body.includes("Hello league")) &&
    leagueChat.some((m) => m.channel === "push" && m.payload.url === "/main-chat")
);
const taggedChat = leagueChatDeliveries(leagueChatUser, { name: "Sam" }, { chatName: "Division 1 chat", preview: "@Riley can you play?", tagged: true, url: "/division-chats/1", type: "division_chat_tag" });
check(
  "a tag uses the same notification channels and names the chat",
  taggedChat.some((m) => m.channel === "email" && m.type === "division_chat_tag" && m.subject.includes("tagged you") && m.html.includes("@Riley can you play?")) &&
    taggedChat.some((m) => m.channel === "push" && m.payload.title.includes("Tagged in Division 1 chat") && m.payload.url === "/division-chats/1")
);
const quietLeague = leagueChatDeliveries({ id: 12, name: "Quiet", email: "quiet@x.com", notifyPrefs: { email: false, sms: false, push: false } }, { name: "Sam" }, { chatName: "Main chat", preview: "Hi", tagged: true, url: "/main-chat", type: "main_chat_tag" });
check("league chat with every channel off queues nothing", quietLeague.length === 0);

const confirmUser = { id: 2, name: "Away", email: "away@x.com", phone: "+447911123456", phoneVerifiedAt: verified, notifyPrefs: { email: true, sms: true, push: true }, pushSubscriptions: [sub] };
const confirmMail = statsActionDeliveries(confirmUser, { kind: "confirm", fixture: { id: 40, week: 2 }, leagueName: "League 1", opponentName: "Home", note: "" });
check(
  "confirming stats emails, texts, and alerts the opponent",
  confirmMail.length === 3 &&
    confirmMail.some((m) => m.channel === "email" && m.type === "confirm_stats" && m.to === "away@x.com" && m.subject.includes("Confirm the stats") && m.html.includes("Home") && m.html.includes("Week 2")) &&
    confirmMail.some((m) => m.channel === "sms" && m.body.includes("confirm")) &&
    confirmMail.some((m) => m.channel === "push" && m.payload.title === "Confirm match stats" && m.payload.url === "/my-matches?fixture=40")
);
const optedOut = statsActionDeliveries({ id: 3, name: "Quiet", email: "q@x.com", notifyPrefs: { email: false, sms: false, push: false } }, { kind: "confirm", fixture: { id: 40, week: 2 }, leagueName: "League 1", opponentName: "Home" });
check("stats confirm with every channel off queues nothing", optedOut.length === 0);
const declinedMail = statsActionDeliveries(confirmUser, { kind: "resubmit_declined", fixture: { id: 41, week: 3 }, leagueName: "League 1", opponentName: "Home", note: "Checkout does not match" });
check(
  "a declined result asks for a resubmit and includes the note",
  declinedMail.some((m) => m.channel === "email" && m.type === "resubmit_stats" && m.subject.includes("Resubmit") && m.html.includes("incorrect") && m.html.includes("Checkout does not match")) &&
    declinedMail.some((m) => m.channel === "push" && m.payload.title === "Resubmit match stats")
);
const disputeMail = statsActionDeliveries({ id: 1, name: "Home", email: "home@x.com", notifyPrefs: { email: true } }, { kind: "resubmit_disputed", fixture: { id: 42, week: 4 }, leagueName: "League 1", opponentName: "Away", note: "Legs are wrong" });
check("a sent-back result emails the player to resubmit", disputeMail.length === 1 && disputeMail[0].html.includes("sent back") && disputeMail[0].html.includes("Legs are wrong"));

const alertDb = {
  leagues: [{ id: 1, name: "League 1" }],
  users: [
    { id: 1, name: "Home", email: "home@x.com" },
    { id: 2, name: "Away", email: "away@x.com" },
  ],
  fixtures: [
    { id: 40, leagueId: 1, week: 2, homeId: 1, awayId: 2, status: "pending_verify", resultSubmittedBy: 1, weekStart: "2026-08-16" },
    { id: 41, leagueId: 1, week: 3, homeId: 1, awayId: 2, status: "scheduled", resubmitRequest: { note: "Checkout does not match" }, weekStart: "2026-08-16" },
    { id: 42, leagueId: 1, week: 4, homeId: 1, awayId: 2, status: "scheduled", statsDisputeNote: "Legs are wrong", weekStart: "2026-08-16" },
    { id: 43, leagueId: 1, week: 9, homeId: 1, awayId: 2, status: "scheduled", resubmitRequest: { note: "Too early" }, weekStart: "2099-01-01", date: "2099-01-04" },
  ],
};
const awayAlerts = statsAlertsFor(alertDb, alertDb.users[1]);
const homeAlerts = statsAlertsFor(alertDb, alertDb.users[0]);
check(
  "the opponent is alerted to confirm, and the submitter is not",
  awayAlerts.some((item) => item.fixtureId === 40 && item.kind === "confirm" && item.opponentName === "Home") &&
    !homeAlerts.some((item) => item.fixtureId === 40)
);
check(
  "both players are alerted when an admin declines incorrect stats",
  homeAlerts.some((item) => item.fixtureId === 41 && item.kind === "resubmit" && item.source === "declined" && item.note === "Checkout does not match") &&
    awayAlerts.some((item) => item.fixtureId === 41 && item.kind === "resubmit" && item.source === "declined")
);
check(
  "both players are alerted when stats are sent back as incorrect",
  homeAlerts.some((item) => item.fixtureId === 42 && item.kind === "resubmit" && item.source === "disputed" && item.note === "Legs are wrong") &&
    awayAlerts.some((item) => item.fixtureId === 42 && item.source === "disputed")
);
check("an unreleased week does not raise a stats alert", !awayAlerts.some((item) => item.fixtureId === 43) && !homeAlerts.some((item) => item.fixtureId === 43));

if (failures) {
  console.error(`\n${failures} check(s) FAILED`);
  process.exit(1);
}
console.log("\nAll notification engine checks passed.");

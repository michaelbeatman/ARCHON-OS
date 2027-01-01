import test from "node:test";
import assert from "node:assert/strict";
import { latestChatOf, sessionAgent, startChat } from "./agentChats.ts";

const sessions = [
  { id: "mc_mixed", profile_name: "clara", last_agent_id: "jenson" },
  { id: "task_1", profile_name: "uwe" },
  { id: "mc_old", profile_name: "clara", archived: true },
  { id: "mc_clara", profile_name: "clara" },
];

test("a chat belongs to whoever answered last, not to whoever it was started with", () => {
  assert.equal(sessionAgent(sessions[0]!), "jenson");
  assert.equal(latestChatOf(sessions, "jenson")?.id, "mc_mixed");
  assert.equal(latestChatOf(sessions, "clara")?.id, "mc_clara");
});

test("automatic runs never open as a conversation", () => {
  assert.equal(latestChatOf(sessions, "uwe"), null);
});

test("coming back opens the same chat with its agent", () => {
  assert.deepEqual(startChat(sessions, null, { sessionId: "mc_clara", agentId: "clara" }), { sessionId: "mc_clara", agentId: "clara" });
  assert.deepEqual(startChat(sessions, null, { sessionId: null, agentId: "uwe" }), { sessionId: null, agentId: "uwe" });
  assert.deepEqual(startChat(sessions, null, { sessionId: "gone", agentId: "uwe" }), { sessionId: "mc_mixed", agentId: "jenson" });
  assert.deepEqual(startChat(sessions, null, null), { sessionId: "mc_mixed", agentId: "jenson" });
});

test("an agent requested elsewhere wins over the remembered chat", () => {
  assert.deepEqual(startChat(sessions, "clara", { sessionId: "mc_mixed", agentId: "jenson" }), { sessionId: "mc_clara", agentId: "clara" });
  assert.deepEqual(startChat(sessions, "uwe", null), { sessionId: null, agentId: "uwe" });
});

import { describe, expect, it } from "vitest";
import { carriesBotMarker, normalizeKaneoEvent } from "../src";

const encoder = new TextEncoder();

describe("Kaneo connector", () => {
  it("normalizes task events with raw-body identity", async () => {
    const body = {
      event: "task.status_changed",
      project: { name: "Transit", workspaceId: "ws-1" },
      task: {
        id: "task-1",
        title: "Ship connector",
        statusName: "In progress",
        priority: "high",
        url: "https://kaneo.example/tasks/task-1",
      },
      actor: { name: "Ada" },
    };
    const raw = encoder.encode(JSON.stringify(body));
    const event = await normalizeKaneoEvent(body, raw, { workspace_id: "ws-1" });
    expect(event).toMatchObject({
      conversationId: "kaneo:task-1",
      user: "Ada",
      trigger: "status_changed",
      meta: { task_id: "task-1", workspace_id: "ws-1" },
    });
    expect(event?.eventKey).toMatch(/^[0-9a-f]{64}$/);
  });

  it("drops bot comments and foreign workspaces", async () => {
    expect(carriesBotMarker("  🤖 already handled")).toBe(true);
    const botComment = {
      event: "task.comment_created",
      project: { workspaceId: "ws-1" },
      task: { id: "task-1", title: "Task" },
      actor: { name: "Transit Bot" },
      data: { comment: "🤖 reply" },
    };
    expect(
      await normalizeKaneoEvent(
        botComment,
        encoder.encode(JSON.stringify(botComment)),
        { workspace_id: "ws-1", bot_actor: "Transit Bot" },
      ),
    ).toBeNull();
    expect(
      await normalizeKaneoEvent(
        { ...botComment, project: { workspaceId: "ws-2" } },
        encoder.encode("foreign"),
        { workspace_id: "ws-1" },
      ),
    ).toBeNull();
  });
});

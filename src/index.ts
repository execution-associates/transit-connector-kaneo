import {
  CONNECTOR_API,
  hmacVerify,
  type Connector,
  type ConnectorCtx,
  type ConnectorEvent,
  type ReplyRequest,
} from "transit-connector-kit";

const BOT_MARKER = "🤖";

type KaneoWebhook = {
  event?: string;
  project?: { id?: string; name?: string; workspaceId?: string };
  task?: {
    id?: string;
    number?: number;
    title?: string;
    status?: string;
    statusName?: string;
    priority?: string;
    url?: string;
  };
  actor?: { id?: string; name?: string };
  data?: Record<string, unknown>;
};

function carriesBotMarker(value: string): boolean {
  return value
    .split("\n")
    .some((line) => line.trimStart().startsWith(BOT_MARKER));
}

function dataString(data: Record<string, unknown> | undefined, key: string): string {
  const value = data?.[key];
  return typeof value === "string" ? value : "";
}


async function normalizeKaneoEvent(
  body: KaneoWebhook,
  raw: Uint8Array,
  config: Record<string, string>,
): Promise<ConnectorEvent | null> {
  if (!body.event?.startsWith("task.") || !body.task?.id) return null;
  if (
    config.workspace_id &&
    body.project?.workspaceId !== config.workspace_id
  ) {
    return null;
  }
  const comment = dataString(body.data, "comment");
  const actor = body.actor?.name || body.actor?.id || "unknown";
  if (
    body.event === "task.comment_created" &&
    (carriesBotMarker(comment) ||
      (config.bot_actor &&
        (body.actor?.id === config.bot_actor || body.actor?.name === config.bot_actor)))
  ) {
    return null;
  }

  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", raw));
  const eventKey = Array.from(digest, (value) =>
    value.toString(16).padStart(2, "0"),
  ).join("");
  const action = body.event.slice("task.".length);
  const task = body.task.title || "(untitled)";
  const project = body.project?.name || "(unknown project)";
  const detail = body.event === "task.comment_created"
    ? comment || "(empty comment)"
    : [
        body.task.statusName || body.task.status,
        body.task.priority,
      ].filter(Boolean).join(" · ");
  const content = [
    `Kaneo ${action.replaceAll("_", " ")} by ${actor}`,
    `${project} · ${task}`,
    detail,
    body.task.url,
  ].filter(Boolean).join("\n");
  return {
    eventKey,
    conversationId: `kaneo:${body.task.id}`,
    user: actor,
    trigger: action,
    content,
    meta: {
      task_id: body.task.id,
      event: body.event,
      ...(body.task.url ? { task_url: body.task.url } : {}),
      ...(body.project?.workspaceId
        ? { workspace_id: body.project.workspaceId }
        : {}),
    },
  };
}

async function webhook(ctx: ConnectorCtx, request: Request): Promise<Response> {
  if (request.method !== "POST") return new Response("Method not allowed", { status: 405 });
  const raw = new Uint8Array(await request.arrayBuffer());
  const signature = request.headers.get("x-kaneo-signature") ?? "";
  if (!(await hmacVerify(ctx.config.webhook_secret ?? "", raw, signature))) {
    return new Response("Forbidden", { status: 403 });
  }
  let body: KaneoWebhook;
  try {
    body = JSON.parse(new TextDecoder().decode(raw)) as KaneoWebhook;
  } catch {
    return new Response("Bad JSON", { status: 400 });
  }
  const event = await normalizeKaneoEvent(body, raw, ctx.config);
  if (!event) return Response.json({ status: "ignored" });
  const result = await ctx.ingest(event);
  ctx.setStatus({ state: "webhook" });
  return Response.json({ status: result.status });
}

async function start(ctx: ConnectorCtx): Promise<void> {
  ctx.setStatus({ state: "webhook" });
}

async function postReply(ctx: ConnectorCtx, request: ReplyRequest): Promise<void> {
  const taskID = request.event.meta?.task_id;
  if (!taskID) throw new Error("Kaneo event has no task_id");
  const apiBase = ctx.config.api_base;
  const botKey = ctx.config.bot_key;
  if (!apiBase || !botKey) throw new Error("Kaneo connector is not configured");
  const message = carriesBotMarker(request.message)
    ? request.message
    : `${BOT_MARKER} ${request.message}`;
  const response = await ctx.fetch(
    `${apiBase.replace(/\/$/u, "")}/api/activity/comment`,
    {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-api-key": botKey,
      },
      body: JSON.stringify({ taskId: taskID, comment: message }),
    },
  );
  if (!response.ok) {
    throw new Error(`Kaneo comment failed (${response.status}): ${await response.text()}`);
  }
}

const kaneo = {
  api: CONNECTOR_API,
  name: "kaneo",
  mode: "webhook",
  configFields: [
    { key: "api_base", label: "API base", required: true },
    { key: "bot_key", label: "Bot key", secret: true, required: true },
    { key: "webhook_secret", label: "Webhook secret", secret: true, required: true },
    { key: "workspace_id", label: "Workspace ID" },
    { key: "bot_actor", label: "Bot actor" },
    { key: "instructions", label: "Agent instructions" },
  ],
  start,
  webhook,
  postReply,
} satisfies Connector;

export { carriesBotMarker, normalizeKaneoEvent };
export default kaneo;

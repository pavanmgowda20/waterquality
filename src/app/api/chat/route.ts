import { NextResponse } from "next/server";
import type { ParameterKey } from "@/lib/types";
import {
  SYSTEM_PROMPT,
  answerLocally,
  buildPromptContext,
  prepareSnapshot,
  type SnapshotInput,
} from "@/lib/water/assistant";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface ChatMessage {
  role: "user" | "assistant";
  content: string;
}

const PARAM_KEYS: ParameterKey[] = ["ph", "turbidity", "tds", "temperature"];

function num(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function sanitizeMessages(input: unknown): ChatMessage[] {
  if (!Array.isArray(input)) return [];
  return input
    .slice(-10)
    .flatMap((raw) => {
      if (!raw || typeof raw !== "object") return [];
      const item = raw as Record<string, unknown>;
      const role = item.role === "assistant" ? "assistant" : item.role === "user" ? "user" : null;
      const content = typeof item.content === "string" ? item.content.trim().slice(0, 2000) : "";
      return role && content ? [{ role, content }] : [];
    });
}

function sanitizeSnapshots(input: unknown): SnapshotInput[] {
  if (!Array.isArray(input)) return [];
  return input.slice(0, 4).flatMap((raw) => {
    if (!raw || typeof raw !== "object") return [];
    const item = raw as Record<string, any>;
    const source = item.source;
    const latest = item.latest;
    if (!source?.id || !latest) return [];

    const trend: Partial<Record<ParameterKey, number[]>> = {};
    if (item.trend && typeof item.trend === "object") {
      for (const key of PARAM_KEYS) {
        const series = item.trend[key];
        if (Array.isArray(series)) {
          trend[key] = series
            .filter((v): v is number => typeof v === "number" && Number.isFinite(v))
            .slice(-12);
        }
      }
    }

    return [
      {
        source: {
          id: String(source.id),
          name: String(source.name ?? source.id),
          location: source.location ? String(source.location) : null,
        },
        latest: {
          source_id: String(source.id),
          ph: num(latest.ph),
          turbidity: num(latest.turbidity),
          tds: num(latest.tds),
          temperature: num(latest.temperature),
          measured_at:
            typeof latest.measured_at === "string"
              ? latest.measured_at
              : new Date().toISOString(),
        },
        trend,
      },
    ];
  });
}

async function callModel(
  apiKey: string,
  messages: ChatMessage[],
  context: string,
): Promise<string | null> {
  const base = (process.env.OPENAI_BASE_URL || "https://api.openai.com/v1").replace(/\/+$/, "");
  const model = process.env.OPENAI_MODEL || "gpt-4o-mini";

  const response = await fetch(`${base}/chat/completions`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      temperature: 0.3,
      max_tokens: 700,
      messages: [
        { role: "system", content: `${SYSTEM_PROMPT}\n\n${context}` },
        ...messages,
      ],
    }),
    signal: AbortSignal.timeout(25_000),
  });

  if (!response.ok) {
    const detail = await response.text().catch(() => "");
    throw new Error(`Model API ${response.status}: ${detail.slice(0, 300)}`);
  }

  const data = await response.json();
  const reply = data?.choices?.[0]?.message?.content;
  return typeof reply === "string" && reply.trim() ? reply.trim() : null;
}

export async function POST(request: Request) {
  let body: any;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const messages = sanitizeMessages(body?.messages);
  if (!messages.length || messages[messages.length - 1].role !== "user") {
    return NextResponse.json(
      { error: "Send a non-empty messages array ending with a user message." },
      { status: 400 },
    );
  }

  const snapshots = sanitizeSnapshots(body?.snapshots).map(prepareSnapshot);
  const question = messages[messages.length - 1].content;
  const context = buildPromptContext(snapshots);

  const apiKey = process.env.OPENAI_API_KEY?.trim();
  if (apiKey) {
    try {
      const reply = await callModel(apiKey, messages, context);
      if (reply) return NextResponse.json({ reply, engine: "llm" });
    } catch (error) {
      console.error("[chat] model call failed, falling back to rules:", error);
    }
  }

  return NextResponse.json({
    reply: answerLocally(question, snapshots),
    engine: "rules",
  });
}

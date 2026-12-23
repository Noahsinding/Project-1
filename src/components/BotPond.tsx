"use client";

import { FormEvent, useEffect, useMemo, useRef, useState } from "react";

type Bot = {
  id: string;
  name: string;
  role: string;
  color: string;
  ink: string;
  blurb: string;
};

type Message = {
  id: string;
  author: "user" | "bot";
  botId: string | null;
  body: string;
  createdAt: string;
};

type Floater = {
  id: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  phase: number;
  bob: number;
};

const FALLBACK_BOTS: Bot[] = [
  { id: "mira", name: "Mira", role: "Calm planner", color: "#7ee0c8", ink: "#08352c", blurb: "Turns a messy day into a short, kind plan." },
  { id: "bolt", name: "Bolt", role: "Practical fixer", color: "#f0b15a", ink: "#3a2204", blurb: "Gets unstuck with the next concrete move." },
  { id: "pip", name: "Pip", role: "Blunt friend", color: "#ff8b98", ink: "#3d1018", blurb: "Says the useful thing in one breath." },
  { id: "lumen", name: "Lumen", role: "Curious explainer", color: "#c3b0ff", ink: "#24164a", blurb: "Explains how things work and asks a sharp question." },
];

function botSize() {
  if (typeof window === "undefined") return 92;
  return window.innerWidth < 520 ? 92 : 112;
}

export function BotPond() {
  const stageRef = useRef<HTMLDivElement>(null);
  const floaters = useRef<Floater[]>([]);
  const nodes = useRef<Record<string, HTMLButtonElement | null>>({});
  const held = useRef<string | null>(null);
  const [bots, setBots] = useState<Bot[]>(FALLBACK_BOTS);
  const [modelReady, setModelReady] = useState<boolean | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const activeBot = useMemo(
    () => bots.find((bot) => bot.id === open) ?? null,
    [bots, open],
  );

  useEffect(() => {
    let cancelled = false;
    fetch("/api/status")
      .then(async (response) => {
        if (!response.ok) throw new Error("status");
        return response.json() as Promise<{ modelReady: boolean; bots: Bot[] }>;
      })
      .then((data) => {
        if (cancelled) return;
        setModelReady(data.modelReady);
        if (data.bots?.length) setBots(data.bots);
      })
      .catch(() => {
        if (!cancelled) setLoadError("The pond could not load. Refresh to try again.");
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const size = botSize();

    const place = () => {
      const width = stage.clientWidth;
      const height = stage.clientHeight;
      floaters.current = bots.map((bot, index) => {
        const angle = (index / bots.length) * Math.PI * 2 + 0.4;
        const speed = reduce ? 8 : 28 + index * 4;
        return {
          id: bot.id,
          x: width * (0.12 + (index % 2) * 0.48),
          y: height * (0.28 + Math.floor(index / 2) * 0.32),
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed * 0.85,
          phase: index * 1.3,
          bob: reduce ? 4 : 10 + index,
        };
      });
    };
    place();

    let frame = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const width = stage.clientWidth;
      const height = stage.clientHeight;
      const pad = 8;
      const items = floaters.current;
      for (const item of items) {
        item.phase += dt;
        if (held.current === item.id) continue;
        item.x += item.vx * dt;
        item.y += item.vy * dt;
        if (item.x < pad) {
          item.x = pad;
          item.vx = Math.abs(item.vx);
        }
        const topLimit = pad + (width < 520 ? 188 : 156);
        if (item.y < topLimit) {
          item.y = topLimit;
          item.vy = Math.abs(item.vy);
        }
        if (item.x > width - size - pad) {
          item.x = width - size - pad;
          item.vx = -Math.abs(item.vx);
        }
        if (item.y > height - size - 28 - pad) {
          item.y = height - size - 28 - pad;
          item.vy = -Math.abs(item.vy);
        }
      }
      for (let i = 0; i < items.length; i += 1) {
        for (let j = i + 1; j < items.length; j += 1) {
          const a = items[i];
          const b = items[j];
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const dist = Math.hypot(dx, dy) || 1;
          const min = size * 0.92;
          if (dist < min) {
            const push = ((min - dist) / dist) * 0.5;
            a.x -= dx * push;
            a.y -= dy * push;
            b.x += dx * push;
            b.y += dy * push;
          }
        }
      }
      for (const item of items) {
        const node = nodes.current[item.id];
        if (!node) continue;
        const bob = Math.sin(item.phase * 1.6) * item.bob;
        node.style.transform = `translate(${item.x}px, ${item.y + bob}px)`;
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    const onResize = () => place();
    window.addEventListener("resize", onResize);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", onResize);
    };
  }, [bots]);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    const load = () => {
      fetch(`/api/threads/${open}`)
        .then(async (response) => {
          if (!response.ok) throw new Error("thread");
          return response.json() as Promise<{ messages: Message[] }>;
        })
        .then((data) => {
          if (!cancelled) setMessages(data.messages);
        })
        .catch(() => {
          if (!cancelled) setError("Could not load this chat.");
        });
    };
    load();
    const timer = window.setInterval(() => {
      if (!sending) load();
    }, 4000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [open, sending]);

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight });
  }, [messages, open, sending]);

  async function onSend(event: FormEvent) {
    event.preventDefault();
    if (!open || sending) return;
    const body = draft.trim();
    if (!body) return;
    setSending(true);
    setError(null);
    setDraft("");
    try {
      const response = await fetch(`/api/threads/${open}/messages`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ body }),
      });
      const data = (await response.json()) as {
        messages?: Message[];
        modelReady?: boolean;
        replyError?: string | null;
        error?: string;
      };
      if (!response.ok) {
        setDraft(body);
        setError(data.error || "The message did not send.");
        return;
      }
      if (typeof data.modelReady === "boolean") setModelReady(data.modelReady);
      setMessages((current) => {
        const seen = new Set(current.map((item) => item.id));
        return [...current, ...(data.messages ?? []).filter((item) => !seen.has(item.id))];
      });
      if (data.replyError) setError(data.replyError);
    } catch {
      setDraft(body);
      setError("The message did not send.");
    } finally {
      setSending(false);
    }
  }

  const title = open === "group" ? "Group chat" : activeBot ? activeBot.name : "";
  const subtitle =
    open === "group"
      ? "Mira, Bolt, Pip, and Lumen answer in their own voices."
      : activeBot
        ? activeBot.role
        : "";

  return (
    <main className="pond">
      <div className="sky" aria-hidden="true" />
      <header className="topbar">
        <div>
          <p className="eyebrow">Bot Pond</p>
          <h1>Who do you want to talk to?</h1>
        </div>
        <button className="group-btn" type="button" onClick={() => { setOpen("group"); setError(null); }}>
          Group chat
        </button>
      </header>

      {modelReady === false && (
        <p className="key-note" role="status">
          The bots cannot reply in this preview. The saved API key is not available here. Publish Bot Pond, then send again.
        </p>
      )}
      {loadError && <p className="key-note">{loadError}</p>}

      <div className="stage" ref={stageRef}>
        {bots.map((bot) => (
          <button
            key={bot.id}
            type="button"
            className={`bot bot-${bot.id}`}
            style={{ ["--bot" as string]: bot.color, ["--ink" as string]: bot.ink }}
            ref={(node) => {
              nodes.current[bot.id] = node;
            }}
            onPointerDown={() => {
              held.current = bot.id;
            }}
            onPointerUp={() => {
              held.current = null;
            }}
            onPointerCancel={() => {
              held.current = null;
            }}
            onPointerLeave={() => {
              if (held.current === bot.id) held.current = null;
            }}
            onClick={() => {
              setOpen(bot.id);
              setError(null);
            }}
            aria-label={`Chat with ${bot.name}, ${bot.role}`}
          >
            <span className="bot-body" aria-hidden="true">
              <span className="eye left" />
              <span className="eye right" />
              <span className="mouth" />
            </span>
            <span className="bot-name">{bot.name}</span>
            <span className="bot-role">{bot.role}</span>
          </button>
        ))}
      </div>

      {open && (
        <section className="sheet" aria-label={title}>
          <div className="sheet-head">
            <div>
              <h2>{title}</h2>
              <p>{subtitle}</p>
            </div>
            <button className="close-btn" type="button" onClick={() => setOpen(null)}>
              Close
            </button>
          </div>
          <div className="messages" ref={listRef}>
            {messages.length === 0 && !sending && (
              <p className="empty">
                {open === "group"
                  ? "Say something. Each helper will answer in their own way."
                  : `${activeBot?.name ?? "This helper"} is listening. ${activeBot?.blurb ?? ""}`}
              </p>
            )}
            {messages.map((message) => {
              const speaker = message.botId ? bots.find((bot) => bot.id === message.botId) : null;
              return (
                <article
                  key={message.id}
                  className={message.author === "user" ? "bubble me" : "bubble them"}
                  style={speaker ? { ["--bot" as string]: speaker.color } : undefined}
                >
                  {message.author === "bot" && <span className="who">{speaker?.name ?? "Bot"}</span>}
                  <p>{message.body}</p>
                </article>
              );
            })}
            {sending && <p className="typing">{open === "group" ? "The helpers are answering…" : `${activeBot?.name ?? "They"} is typing…`}</p>}
          </div>
          {error && <p className="sheet-error">{error}</p>}
          <form className="composer" onSubmit={onSend}>
            <label className="sr-only" htmlFor="draft">
              Message
            </label>
            <textarea
              id="draft"
              rows={1}
              value={draft}
              maxLength={2000}
              placeholder={open === "group" ? "Message the group" : `Message ${activeBot?.name ?? ""}`}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter" && !event.shiftKey) {
                  event.preventDefault();
                  event.currentTarget.form?.requestSubmit();
                }
              }}
            />
            <button type="submit" disabled={sending || draft.trim() === ""}>
              Send
            </button>
          </form>
        </section>
      )}
    </main>
  );
}

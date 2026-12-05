import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { MessageSquare, RotateCcw, Send, X } from 'lucide-react';
import { buildAssistantContext } from '../engine/assistantContext';
import type { PipelineResult } from '../engine/types';

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
}

interface AiAssistantProps {
  result: PipelineResult | null;
}

const GENERAL_PROMPTS = [
  'What is shrinkflation and how does PackTruth spot it?',
  'How are unit prices per 100g or 100ml calculated?',
  'What columns work best in my spreadsheet?',
];

const DATASET_PROMPTS = [
  'Which products had the worst shrinkflation?',
  'Which store is cheapest overall?',
  'How much extra is this costing shoppers?',
  'Summarize the top early warnings and risks.',
];

function renderInlineBold(text: string): ReactNode[] {
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={idx} className="font-semibold text-slate-900">
          {part.slice(2, -2)}
        </strong>
      );
    }
    return <span key={idx}>{part}</span>;
  });
}

function FormattedReply({ text }: { text: string }) {
  const lines = text.split('\n');
  const blocks: ReactNode[] = [];
  let listItems: string[] = [];

  const flushList = (keyBase: number) => {
    if (listItems.length === 0) return;
    blocks.push(
      <ul key={`list-${keyBase}`} className="my-1.5 list-disc space-y-1 pl-4 text-slate-700">
        {listItems.map((item, i) => (
          <li key={i}>{renderInlineBold(item)}</li>
        ))}
      </ul>,
    );
    listItems = [];
  };

  lines.forEach((rawLine, idx) => {
    const line = rawLine.trim();
    if (!line) {
      flushList(idx);
      return;
    }
    const bulletMatch = line.match(/^(?:[-*•]|\d+\.)\s+(.*)$/);
    if (bulletMatch) {
      listItems.push(bulletMatch[1]);
    } else {
      flushList(idx);
      blocks.push(
        <p key={`p-${idx}`} className="leading-relaxed text-slate-700 [&:not(:first-child)]:mt-1.5">
          {renderInlineBold(line)}
        </p>,
      );
    }
  });
  flushList(lines.length);

  return <div className="text-[13px]">{blocks}</div>;
}

export function AiAssistant({ result }: AiAssistantProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [isStreaming, setIsStreaming] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const scrollRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const datasetContext = useMemo(() => buildAssistantContext(result), [result]);
  const hasDataset = Boolean(result && result.success && datasetContext);
  const starterPrompts = hasDataset ? DATASET_PROMPTS : GENERAL_PROMPTS;

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen]);

  useEffect(() => {
    if (isOpen && scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, isStreaming, isOpen]);

  useEffect(() => {
    if (isOpen) {
      setTimeout(() => inputRef.current?.focus(), 60);
    }
  }, [isOpen]);

  const sendMessage = async (questionText: string) => {
    const trimmed = questionText.trim();
    if (!trimmed || isStreaming) return;

    setErrorMsg(null);
    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      content: trimmed,
    };
    const assistantId = `a-${Date.now()}`;
    const nextHistory = [...messages, userMsg];

    setMessages([...nextHistory, { id: assistantId, role: 'assistant', content: '' }]);
    setInput('');
    setIsStreaming(true);

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const resp = await fetch('/api/assistant/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messages: nextHistory.map((m) => ({ role: m.role, content: m.content })),
          datasetContext,
        }),
        signal: controller.signal,
      });

      const contentType = resp.headers.get('content-type') ?? '';
      if (!resp.ok || !contentType.includes('text/event-stream')) {
        let errText = `Assistant request failed (${resp.status})`;
        try {
          const data = (await resp.json()) as { error?: string };
          if (data.error) errText = data.error;
        } catch {
          // keep fallback status message
        }
        throw new Error(errText);
      }

      if (!resp.body) {
        throw new Error('No response stream received from server.');
      }

      const reader = resp.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let accumulated = '';

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const events = buffer.split('\n\n');
        buffer = events.pop() ?? '';

        for (const evt of events) {
          const dataLine = evt
            .split('\n')
            .find((l) => l.startsWith('data:'));
          if (!dataLine) continue;
          const payloadRaw = dataLine.slice(5).trim();
          if (!payloadRaw) continue;

          const payload = JSON.parse(payloadRaw) as {
            delta?: string;
            done?: boolean;
            error?: string;
          };

          if (payload.error) {
            throw new Error(payload.error);
          }

          if (payload.delta) {
            accumulated += payload.delta;
            setMessages((prev) =>
              prev.map((m) => (m.id === assistantId ? { ...m, content: accumulated } : m)),
            );
          }
        }
      }

      if (!accumulated.trim()) {
        throw new Error('The assistant did not return a reply. Please try again.');
      }
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') return;
      const msg = err instanceof Error ? err.message : 'Unable to reach assistant.';
      setErrorMsg(msg);
      // Remove empty assistant placeholder on error
      setMessages((prev) => prev.filter((m) => !(m.id === assistantId && !m.content.trim())));
    } finally {
      setIsStreaming(false);
    }
  };

  const handleClear = () => {
    abortRef.current?.abort();
    setIsStreaming(false);
    setMessages([]);
    setErrorMsg(null);
  };

  return (
    <>
      {/* Floating Launcher */}
      {!isOpen && (
        <button
          type="button"
          onClick={() => setIsOpen(true)}
          className="fixed right-5 bottom-5 z-30 inline-flex h-11 items-center gap-2 whitespace-nowrap rounded-full bg-[#14282E] px-4 text-xs font-semibold text-white shadow-lg transition hover:bg-[#1e3a42] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#14282E]"
        >
          <MessageSquare className="h-4 w-4" />
          Ask PackTruth AI
        </button>
      )}

      {/* Slide-over Assistant Panel */}
      {isOpen && (
        <div
          role="dialog"
          aria-label="PackTruth AI Assistant"
          className="fixed inset-y-0 right-0 z-40 flex w-full max-w-md flex-col border-l border-slate-200 bg-white shadow-2xl"
        >
          {/* Header */}
          <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-5 py-4">
            <div className="min-w-0">
              <h2 className="text-base font-bold text-slate-900">PackTruth Assistant</h2>
              <p className="mt-0.5 truncate text-xs text-slate-500">
                {hasDataset && result
                  ? `Answering from ${result.filename} · ${result.dashboardMetrics.totalProducts} products`
                  : 'Ask about shrinkflation, unit pricing, or spreadsheet setup'}
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-1">
              {messages.length > 0 && (
                <button
                  type="button"
                  onClick={handleClear}
                  title="Start a new chat"
                  className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 text-xs font-medium text-slate-600 transition hover:bg-slate-100 hover:text-slate-900"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Clear
                </button>
              )}
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                aria-label="Close assistant"
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 transition hover:bg-slate-100 hover:text-slate-900"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Messages Area */}
          <div ref={scrollRef} className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
            {messages.length === 0 ? (
              <div className="space-y-4 pt-2">
                <p className="text-sm leading-relaxed text-slate-600">
                  {hasDataset
                    ? 'I can summarize your loaded dataset, compare store prices, explain shrinkflation cases, or highlight early warnings.'
                    : 'Load a dataset to ask questions about specific products and stores, or ask anything about how PackTruth detects hidden price hikes.'}
                </p>

                <div className="space-y-2">
                  <div className="text-xs font-semibold text-slate-500">Suggested questions</div>
                  <div className="flex flex-col gap-2">
                    {starterPrompts.map((prompt) => (
                      <button
                        key={prompt}
                        type="button"
                        onClick={() => void sendMessage(prompt)}
                        className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-left text-xs font-medium text-slate-800 transition hover:border-[#14282E] hover:bg-white"
                      >
                        {prompt}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            ) : (
              messages.map((m) => (
                <div
                  key={m.id}
                  className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}
                >
                  {m.role === 'user' ? (
                    <div className="max-w-[85%] rounded-2xl rounded-br-sm bg-[#14282E] px-3.5 py-2.5 text-[13px] leading-relaxed text-white">
                      {m.content}
                    </div>
                  ) : (
                    <div className="max-w-[92%] rounded-2xl rounded-bl-sm border border-slate-200 bg-slate-50 px-3.5 py-2.5">
                      {m.content ? (
                        <FormattedReply text={m.content} />
                      ) : (
                        <span className="text-xs text-slate-500">Analyzing…</span>
                      )}
                    </div>
                  )}
                </div>
              ))
            )}

            {errorMsg && (
              <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-900">
                {errorMsg}
              </div>
            )}
          </div>

          {/* Input Bar */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void sendMessage(input);
            }}
            className="border-t border-slate-200 bg-white px-4 py-3"
          >
            <div className="flex items-end gap-2">
              <textarea
                ref={inputRef}
                rows={1}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    void sendMessage(input);
                  }
                }}
                placeholder={
                  hasDataset
                    ? 'Ask about products, stores, or inflation…'
                    : 'Ask about shrinkflation or PackTruth…'
                }
                className="max-h-28 min-h-[40px] flex-1 resize-none rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#14282E] focus:bg-white focus:outline-none"
              />
              <button
                type="submit"
                disabled={isStreaming || !input.trim()}
                aria-label="Send message"
                className="inline-flex h-10 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl bg-[#14282E] px-3.5 text-xs font-semibold text-white transition hover:bg-[#1e3a42] disabled:cursor-not-allowed disabled:opacity-45"
              >
                <Send className="h-3.5 w-3.5" />
                Send
              </button>
            </div>
          </form>
        </div>
      )}
    </>
  );
}

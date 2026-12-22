"use client";

import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from "react";
import TextareaAutosize from "react-textarea-autosize";
import { Mic } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Icon as UiIcon } from "@/components/ui/Icon";
import { Kbd } from "@/components/ui/Kbd";
import { useSpeechCapture } from "@/hooks/useSpeechCapture";

/**
 * Where the next thought goes, at the end of the thread. `#write` in the
 * address ("Pick it up" on Think) opens the page here, ready to type.
 */
export function ThreadComposer({
  onAdd,
}: {
  /** Resolves to whether it was saved; the text stays put if it wasn't. */
  onAdd: (text: string) => Promise<boolean>;
}) {
  const [text, setText] = useState("");
  const [saving, setSaving] = useState(false);
  const fieldRef = useRef<HTMLTextAreaElement>(null);
  const spokenAfter = useRef("");
  const speech = useSpeechCapture({
    onSegments: (segments) =>
      setText(
        [spokenAfter.current, ...segments.map((s) => s.trim())]
          .filter(Boolean)
          .join(" "),
      ),
    onError: (error) => {
      if (error === "denied") {
        toast.error("Microphone is blocked", {
          description: "Allow it in your browser's site settings to speak.",
        });
      } else if (error === "unavailable") {
        toast.error("Voice isn't available here", {
          description:
            "This browser can't turn speech into text right now. Type it instead.",
        });
      }
    },
  });

  useEffect(() => {
    if (window.location.hash !== "#write") return;
    fieldRef.current?.scrollIntoView({ block: "center" });
    fieldRef.current?.focus({ preventScroll: true });
  }, []);

  const add = async (event?: FormEvent) => {
    event?.preventDefault();
    const thought = text.trim();
    if (!thought || saving) return;
    speech.stop();
    setSaving(true);
    if (await onAdd(thought)) {
      // Unless the next one is already being typed.
      setText((now) => (now.trim() === thought ? "" : now));
      // The new thought pushed this down; keep it in view for the next one.
      requestAnimationFrame(() =>
        fieldRef.current?.form?.scrollIntoView?.({ block: "nearest" }),
      );
    }
    setSaving(false);
  };

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
      event.preventDefault();
      void add();
    }
  };

  return (
    <form id="write" onSubmit={add} className="thread-composer">
      <TextareaAutosize
        ref={fieldRef}
        aria-label="Continue the thought"
        placeholder="Continue the thought…"
        value={text}
        onChange={(event) => setText(event.target.value)}
        onKeyDown={onKeyDown}
        minRows={2}
        maxRows={14}
        className="think-write font-heading"
      />
      <div className="flex items-center gap-2">
        {speech.supported && (
          <button
            type="button"
            onClick={() => {
              if (speech.listening) return speech.stop();
              spokenAfter.current = text.trim();
              speech.start();
            }}
            aria-label={speech.listening ? "Stop listening" : "Speak instead"}
            aria-pressed={speech.listening}
            className="think-act -ml-2"
          >
            <UiIcon className="size-5" icon={Mic} />
          </button>
        )}
        <Kbd className="ml-auto hidden border-none bg-transparent text-[var(--text-3)] md:inline-flex">
          Ctrl+Enter
        </Kbd>
        <Button
          type="submit"
          variant="primary"
          disabled={!text.trim() || saving}
          className="!h-11 !rounded-full max-md:ml-auto"
        >
          {saving ? "Adding…" : "Add entry"}
        </Button>
      </div>
    </form>
  );
}

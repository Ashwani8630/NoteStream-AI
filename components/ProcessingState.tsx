"use client";

import { useEffect, useState } from "react";
import { CheckCircle2, Loader2, Sparkles } from "lucide-react";
import type { SourceCategory } from "@/lib/schema";

interface ProcessingStateProps {
  sourceLabel: string;
  sourceType: SourceCategory;
}

const PROCESSING_STEPS = [
  {
    title: "Ingesting media...",
    detail: "Preparing audio, video, or transcript stream for Gemini 3.5 Flash-Lite",
  },
  {
    title: "Extracting key moments & timestamps...",
    detail: "Identifying chapter transitions, core themes, and discussion flow",
  },
  {
    title: "Structuring action items & decisions...",
    detail: "Assigning owners, priorities, deadlines, and open follow-ups",
  },
];

export function ProcessingState({
  sourceLabel,
  sourceType,
}: ProcessingStateProps) {
  const [activeStep, setActiveStep] = useState(0);

  useEffect(() => {
    const t1 = setTimeout(() => setActiveStep(1), 2200);
    const t2 = setTimeout(() => setActiveStep(2), 5200);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, []);

  return (
    <section
      aria-live="polite"
      aria-label="Analyzing media"
      className="w-full max-w-xl mx-auto rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-6 sm:p-8 shadow-sm"
    >
      <div className="flex items-center gap-3 mb-5">
        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-50 dark:bg-indigo-950/70 text-indigo-600 dark:text-indigo-400">
          <Sparkles className="w-5 h-5 animate-pulse" aria-hidden="true" />
        </div>
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="text-xs font-medium uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
              {sourceType}
            </span>
          </div>
          <p className="truncate text-sm font-medium text-zinc-900 dark:text-zinc-100">
            {sourceLabel}
          </p>
        </div>
      </div>

      {/* Indeterminate progress bar */}
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-800 mb-6">
        <div className="ns-progress-bar h-full w-2/5 rounded-full bg-indigo-600 dark:bg-indigo-400" />
      </div>

      <ol className="space-y-4">
        {PROCESSING_STEPS.map((step, index) => {
          const isCompleted = index < activeStep;
          const isCurrent = index === activeStep;
          return (
            <li
              key={step.title}
              className={`flex items-start gap-3 transition-opacity duration-300 ${
                index > activeStep ? "opacity-45" : "opacity-100"
              }`}
            >
              <div className="mt-0.5 shrink-0">
                {isCompleted ? (
                  <CheckCircle2
                    className="w-5 h-5 text-emerald-600 dark:text-emerald-400"
                    aria-hidden="true"
                  />
                ) : isCurrent ? (
                  <Loader2
                    className="w-5 h-5 text-indigo-600 dark:text-indigo-400 animate-spin"
                    aria-hidden="true"
                  />
                ) : (
                  <span className="block h-5 w-5 rounded-full border-2 border-zinc-300 dark:border-zinc-700" />
                )}
              </div>
              <div>
                <p
                  className={`text-sm font-medium ${
                    isCurrent
                      ? "text-zinc-900 dark:text-zinc-50"
                      : "text-zinc-700 dark:text-zinc-300"
                  }`}
                >
                  {step.title}
                </p>
                <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                  {step.detail}
                </p>
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

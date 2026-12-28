"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Calculator, Download, Play, Square } from "lucide-react";
import { api } from "@/services/api";
import type { PerformanceTestRun } from "@/types/speechsync";
import { GlassCard } from "@/components/ui/GlassCard";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { useToast } from "@/components/ui/ToastProvider";
import { PerformanceCharts } from "@/components/performance/PerformanceCharts";

export default function PerformanceTestingPage() {
  const { pushToast } = useToast();
  const [runs, setRuns] = useState<PerformanceTestRun[]>([]);
  const [active, setActive] = useState<{ id: string; test_name: string; progress: number; participant_count: number }[]>([]);
  const [comparison, setComparison] = useState<Parameters<typeof PerformanceCharts>[0]["comparison"]>([]);
  const [byModel, setByModel] = useState<Parameters<typeof PerformanceCharts>[0]["byModel"]>([]);

  // Test Runner Config
  const [testName, setTestName] = useState("Multi-Stream Faster-Whisper Benchmark");
  const [participantCount, setParticipantCount] = useState(5);
  const [whisperModel, setWhisperModel] = useState("base.en");
  const [computeDevice, setComputeDevice] = useState("auto");
  const [durationSeconds, setDurationSeconds] = useState(6);
  const [testMode, setTestMode] = useState<"real_stt_pipeline" | "simulated_demo">("real_stt_pipeline");
  const [referenceText, setReferenceText] = useState("");

  // WER & CER Interactive Calculator
  const [refInput, setRefInput] = useState("Today we are evaluating real time speech recognition across ten streams");
  const [hypInput, setHypInput] = useState("Today we are evaluating real time speech recognition across ten stream");
  const [werResult, setWerResult] = useState<{
    substitutions: number;
    deletions: number;
    insertions: number;
    reference_words: number;
    wer_percent: number;
    cer_percent: number;
  } | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await api.listPerformance();
      setRuns(res.runs);
      setActive(res.active);
      setComparison(res.comparison);
      setByModel(res.by_model);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    void load();
    const timer = setInterval(() => void load(), 2500);
    return () => clearInterval(timer);
  }, [load]);

  const startTest = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await api.runPerformanceTest({
        test_name: testName,
        participant_count: participantCount,
        whisper_model: whisperModel,
        compute_device: computeDevice,
        duration_seconds: durationSeconds,
        test_mode: testMode,
        reference_text: referenceText.trim() || undefined,
      });
      pushToast("Benchmark Started", "success", `Run ${res.run.id} (${participantCount} participants)`);
      void load();
    } catch (err) {
      pushToast("Start Failed", "error", err instanceof Error ? err.message : "Failed");
    }
  };

  const stopTest = async (id: string) => {
    await api.stopPerformanceTest(id);
    pushToast("Benchmark Stopped", "info", id);
    void load();
  };

  const calcWer = async () => {
    const res = await api.evaluateWer(refInput, hypInput);
    setWerResult(res);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-50">Performance & Scalability Testing</h1>
          <p className="text-sm text-slate-400">
            Evaluate 5, 6, 8, and 10 simultaneous participant streams across Whisper models and CPU/GPU devices.
          </p>
        </div>

        <a
          href={api.performanceExportUrl()}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900/70 px-4 py-2 text-xs font-medium text-slate-200 hover:border-cyan-500/40"
        >
          <Download className="h-4 w-4 text-cyan-400" />
          Export Results CSV
        </a>
      </div>

      {/* Test Execution Interface */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <GlassCard className="lg:col-span-7">
          <h2 className="mb-4 text-base font-semibold text-slate-100">Test Execution Runner</h2>
          <form onSubmit={startTest} className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-300">Test Label</label>
              <input
                type="text"
                value={testName}
                onChange={(e) => setTestName(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-900/80 px-3 py-2 text-xs text-slate-100"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300">Participant Count</label>
              <select
                value={participantCount}
                onChange={(e) => setParticipantCount(Number(e.target.value))}
                className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-900/80 px-3 py-2 text-xs text-slate-100"
              >
                <option value={5}>5 Participants</option>
                <option value={6}>6 Participants</option>
                <option value={8}>8 Participants</option>
                <option value={10}>10 Participants</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300">Whisper Model</label>
              <select
                value={whisperModel}
                onChange={(e) => setWhisperModel(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-900/80 px-3 py-2 text-xs text-slate-100"
              >
                <option value="tiny.en">tiny.en (Fastest)</option>
                <option value="tiny">tiny (Multilingual)</option>
                <option value="base.en">base.en</option>
                <option value="base">base</option>
                <option value="small">small</option>
                <option value="medium">medium</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300">Compute Device</label>
              <select
                value={computeDevice}
                onChange={(e) => setComputeDevice(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-900/80 px-3 py-2 text-xs text-slate-100"
              >
                <option value="auto">Auto (CUDA if available, CPU fallback)</option>
                <option value="cpu">CPU (int8)</option>
                <option value="cuda">GPU (CUDA)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300">Test Duration (seconds)</label>
              <input
                type="number"
                min={2}
                max={60}
                value={durationSeconds}
                onChange={(e) => setDurationSeconds(Number(e.target.value))}
                className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-900/80 px-3 py-2 text-xs text-slate-100"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300">Execution Mode</label>
              <select
                value={testMode}
                onChange={(e) => setTestMode(e.target.value as "real_stt_pipeline" | "simulated_demo")}
                className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-900/80 px-3 py-2 text-xs text-slate-100"
              >
                <option value="real_stt_pipeline">Real STT Pipeline (Measured)</option>
                <option value="simulated_demo">Simulated Scalability Demo</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300">
                Ground-Truth Transcript (optional)
              </label>
              <input
                type="text"
                value={referenceText}
                onChange={(e) => setReferenceText(e.target.value)}
                placeholder="Leave blank -> accuracy marked Unavailable"
                className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-900/80 px-3 py-2 text-xs text-slate-100"
              />
            </div>

            <div className="flex items-center gap-3 sm:col-span-2">
              <button
                type="submit"
                className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-indigo-600 to-cyan-600 px-5 py-2.5 text-xs font-semibold text-white hover:opacity-95"
              >
                <Play className="h-3.5 w-3.5" /> Start Test
              </button>
              {active.map((a) => (
                <button
                  key={a.id}
                  type="button"
                  onClick={() => void stopTest(a.id)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/40 bg-rose-500/15 px-3 py-2 text-xs font-medium text-rose-300"
                >
                  <Square className="h-3.5 w-3.5" /> Stop ({a.participant_count}p • {a.progress}%)
                </button>
              ))}
            </div>
          </form>
        </GlassCard>

        {/* WER & CER Calculator */}
        <GlassCard className="lg:col-span-5">
          <div className="mb-3 flex items-center gap-2">
            <Calculator className="h-4 w-4 text-cyan-400" />
            <h2 className="text-base font-semibold text-slate-100">WER & CER Accuracy Evaluator</h2>
          </div>
          <p className="mb-3 text-xs text-slate-400">
            WER = (Substitutions + Deletions + Insertions) / Total Reference Words
          </p>
          <div className="space-y-2.5">
            <div>
              <label className="text-[11px] font-medium text-slate-400">Ground-Truth Reference</label>
              <textarea
                rows={2}
                value={refInput}
                onChange={(e) => setRefInput(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-900/80 p-2 text-xs text-slate-100"
              />
            </div>
            <div>
              <label className="text-[11px] font-medium text-slate-400">Hypothesis Transcript</label>
              <textarea
                rows={2}
                value={hypInput}
                onChange={(e) => setHypInput(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-900/80 p-2 text-xs text-slate-100"
              />
            </div>
            <button
              type="button"
              onClick={() => void calcWer()}
              className="w-full rounded-xl border border-cyan-500/40 bg-cyan-500/15 py-2 text-xs font-semibold text-cyan-300 hover:bg-cyan-500/25"
            >
              Compute Exact WER & CER
            </button>
            {werResult ? (
              <div className="grid grid-cols-3 gap-2 rounded-xl border border-slate-800 bg-slate-900/70 p-3 text-center text-xs">
                <div>
                  <div className="text-slate-400">WER</div>
                  <div className="font-bold text-emerald-400">{werResult.wer_percent}%</div>
                </div>
                <div>
                  <div className="text-slate-400">CER</div>
                  <div className="font-bold text-cyan-400">{werResult.cer_percent}%</div>
                </div>
                <div>
                  <div className="text-slate-400">S / D / I</div>
                  <div className="font-bold text-slate-200">
                    {werResult.substitutions}/{werResult.deletions}/{werResult.insertions}
                  </div>
                </div>
              </div>
            ) : null}
          </div>
        </GlassCard>
      </div>

      {/* 6 Performance Comparison Charts */}
      <PerformanceCharts comparison={comparison} byModel={byModel} />

      {/* Recorded Runs Table */}
      <GlassCard>
        <h2 className="mb-3 text-base font-semibold text-slate-100">Evaluated Benchmark Runs</h2>
        {runs.length === 0 ? (
          <div className="p-6 text-center text-xs text-slate-400">
            No benchmark runs recorded yet. Launch a 5, 6, 8, or 10 participant test above.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-800 uppercase text-slate-400">
                <tr>
                  <th className="py-2.5 pr-4">Test Name</th>
                  <th className="py-2.5 pr-4">Mode</th>
                  <th className="py-2.5 pr-4">Participants</th>
                  <th className="py-2.5 pr-4">Model / Device</th>
                  <th className="py-2.5 pr-4">Avg / P95 Latency</th>
                  <th className="py-2.5 pr-4">WER / CER</th>
                  <th className="py-2.5 pr-4">CPU / RAM / GPU</th>
                  <th className="py-2.5">Bandwidth</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {runs.map((r) => (
                  <tr key={r.id}>
                    <td className="py-2.5 pr-4 font-medium text-slate-100">{r.test_name}</td>
                    <td className="py-2.5 pr-4">
                      <StatusBadge
                        label={r.test_mode === "simulated_demo" ? "Simulated Demo" : "Measured"}
                        variant={r.test_mode === "simulated_demo" ? "amber" : "green"}
                      />
                    </td>
                    <td className="py-2.5 pr-4 text-slate-200">{r.participant_count}</td>
                    <td className="py-2.5 pr-4 text-cyan-300">
                      {r.whisper_model} / {r.compute_device}
                    </td>
                    <td className="py-2.5 pr-4 text-amber-300">
                      {r.avg_latency_ms} ms / {r.p95_latency_ms} ms
                    </td>
                    <td className="py-2.5 pr-4 text-slate-300">
                      {r.wer_percent !== null ? `${r.wer_percent}% / ${r.cer_percent}%` : "Unavailable (no ground truth)"}
                    </td>
                    <td className="py-2.5 pr-4 text-slate-300">
                      {r.cpu_percent}% • {Math.round(r.ram_mb)} MB • {r.gpu_percent !== null ? `${r.gpu_percent}%` : "N/A"}
                    </td>
                    <td className="py-2.5 text-slate-300">{r.bandwidth_kbps} kbps</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </GlassCard>
    </div>
  );
}

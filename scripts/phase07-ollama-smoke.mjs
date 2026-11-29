// Phase 07 feasibility gate. Synthetic data only; no Firebase or user input.
import { performance } from "node:perf_hooks";

const base = "http://127.0.0.1:11434";
const model = process.argv[2];
if (!model || !/^[a-z0-9][a-z0-9._-]*:[a-z0-9._-]+$/i.test(model) || /cloud/i.test(model)) {
  console.error("Usage: node scripts/phase07-ollama-smoke.mjs <installed-local-model:tag>");
  process.exit(1);
}

async function request(path, init = {}) {
  const res = await fetch(base + path, {
    ...init,
    redirect: "error",
    signal: AbortSignal.timeout(120_000),
  });
  if (!res.ok) throw new Error("Ollama HTTP " + res.status);
  return res.json();
}

try {
  const tags = await request("/api/tags");
  if (!Array.isArray(tags.models) || !tags.models.some((item) => item.name === model)) {
    throw new Error("Exact local model tag not installed; no model was downloaded.");
  }
  const prompt = [
    "MediCare AI là ứng dụng hỗ trợ người cao tuổi quản lý thuốc.",
    "Thông tin chức năng giả lập: người dùng mở mục Lịch uống thuốc để xem lịch hôm nay.",
    "Hãy trả lời bằng tiếng Việt, tối đa 2 câu, không bổ sung chức năng không được nêu.",
    "Câu hỏi: Tôi muốn xem lịch uống thuốc hôm nay thì làm thế nào?",
  ].join("\n");
  for (let i = 1; i <= 2; i++) {
    const start = performance.now();
    const result = await request("/api/generate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model, prompt, stream: false,
        options: { num_ctx: 2048, num_predict: 160, temperature: 0.2 },
        keep_alive: "5m",
      }),
    });
    if (result.done !== true || typeof result.response !== "string" || !result.response.trim()) {
      throw new Error("Incomplete or empty model response.");
    }
    console.log(JSON.stringify({
      attempt: i, model: result.model,
      seconds: Number(((performance.now() - start) / 1000).toFixed(2)),
      loadSeconds: typeof result.load_duration === "number" ? result.load_duration / 1e9 : null,
      tokens: result.eval_count ?? null,
      answer: result.response.trim(),
    }, null, 2));
  }
  console.log("Received two responses. Review Vietnamese quality and latency manually; this is not medical or iPhone acceptance.");
} catch (error) {
  console.error("Smoke test failed:", error instanceof Error ? error.message : "Unknown error");
  process.exitCode = 1;
}

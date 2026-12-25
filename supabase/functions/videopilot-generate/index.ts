// VideoPilot AI — secure Magic Hour text-to-video proxy.
// Deploy as Supabase Edge Function: videopilot-generate
// Required Edge Function secret: MAGIC_HOUR_API_KEY
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
async function providerRequest(path: string, key: string, init: RequestInit = {}) {
  const response = await fetch("https://api.magichour.ai" + path, {
    ...init,
    headers: {
      "Authorization": "Bearer " + key,
      "Accept": "application/json",
      ...(init.body ? { "Content-Type": "application/json" } : {}),
      ...(init.headers || {}),
    },
  });
  const raw = await response.text();
  let data: any = {};
  try { data = raw ? JSON.parse(raw) : {}; } catch { data = { message: raw.slice(0, 500) }; }
  if (!response.ok) {
    const message = data.message || data.error?.message || data.code || "Magic Hour API request failed.";
    return { ok: false, status: response.status, data, message };
  }
  return { ok: true, status: response.status, data, message: "" };
}
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "POST required" }, 405);
  const key = Deno.env.get("MAGIC_HOUR_API_KEY");
  if (!key) return json({ error: "Video generation is not configured. Add MAGIC_HOUR_API_KEY to Supabase Edge Function secrets." }, 503);
  const auth = req.headers.get("Authorization");
  if (!auth?.startsWith("Bearer ")) return json({ error: "Please sign in again." }, 401);
  try {
    const body = await req.json();
    const action = String(body.action || "");
    if (action === "submit") {
      const prompt = String(body.prompt || "").trim();
      if (!prompt || prompt.length > 1500) return json({ error: "Video prompt must be between 1 and 1,500 characters." }, 400);
      const duration = Number(body.duration) === 5 ? 5 : 10;
      const aspect = ["9:16", "1:1", "16:9"].includes(String(body.aspect_ratio)) ? String(body.aspect_ratio) : "9:16";
      const name = String(body.name || "VideoPilot AI advert").slice(0, 80);
      const idempotencyKey = crypto.randomUUID();
      const result = await providerRequest("/v1/text-to-video", key, {
        method: "POST",
        headers: { "Idempotency-Key": idempotencyKey },
        body: JSON.stringify({
          name,
          model: "ltx-2.5",
          resolution: "480p",
          end_seconds: duration,
          aspect_ratio: aspect,
          audio: false,
          style: { prompt },
        }),
      });
      if (!result.ok) return json({ error: result.message, provider_code: result.data.code || null, provider_status: result.status, details: result.data }, result.status);
      if (!result.data.id) return json({ error: "Magic Hour accepted the request but did not return a project ID.", details: result.data }, 502);
      return json({ project_id: result.data.id, status: "queued", credits_charged: result.data.credits_charged ?? null });
    }
    const projectId = String(body.project_id || "");
    if (!/^[a-zA-Z0-9_-]{8,120}$/.test(projectId)) return json({ error: "Invalid Magic Hour project ID." }, 400);
    if (action === "status" || action === "result") {
      const result = await providerRequest("/v1/video-projects/" + encodeURIComponent(projectId), key);
      if (!result.ok) return json({ error: result.message, provider_code: result.data.code || null, provider_status: result.status, details: result.data }, result.status);
      const project = result.data;
      if (action === "status") {
        const status = String(project.status || "queued").toLowerCase();
        const message = project.error?.message || project.error?.detail || (status === "error" ? "The video render failed." : null);
        return json({ project_id: project.id, status, message, credits_charged: project.credits_charged ?? null });
      }
      const videoUrl = Array.isArray(project.downloads) ? project.downloads[0]?.url : null;
      if (String(project.status).toLowerCase() !== "complete" || !videoUrl) {
        return json({ error: "The video is not ready to download yet.", status: project.status || "queued" }, 409);
      }
      return json({ project_id: project.id, video_url: videoUrl, status: project.status, credits_charged: project.credits_charged ?? null });
    }
    return json({ error: "Unknown action." }, 400);
  } catch (error) {
    return json({ error: error instanceof Error ? error.message : "Unexpected generation error." }, 500);
  }
});

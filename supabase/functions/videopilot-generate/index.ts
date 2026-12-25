// VideoPilot AI — JSON2Video photo-reel proxy.
// Deploy as Supabase Edge Function: videopilot-generate
// Required Edge Function secret: JSON2VIDEO_API_KEY
// API docs: https://json2video.com/docs/v2/reference/api-endpoints/reels-create
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

async function json2video(path: string, key: string, init: RequestInit = {}) {
  const response = await fetch("https://api.json2video.com/v2" + path, {
    ...init,
    headers: {
      "x-api-key": key,
      "Accept": "application/json",
      ...(init.body ? { "Content-Type": "application/json" } : {}),
      ...(init.headers || {}),
    },
  });
  const raw = await response.text();
  let data: any = {};
  try { data = raw ? JSON.parse(raw) : {}; }
  catch { data = { message: raw.slice(0, 1000) }; }
  if (!response.ok || data.success === false) {
    return {
      ok: false,
      status: response.status || 502,
      data,
      message: data.message || data.error?.message || "JSON2Video request failed.",
    };
  }
  return { ok: true, status: response.status, data, message: "" };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "POST required" }, 405);

  const key = Deno.env.get("JSON2VIDEO_API_KEY");
  if (!key) return json({ error: "Video generation is not configured. Add JSON2VIDEO_API_KEY to Supabase Edge Function secrets." }, 503);

  const auth = req.headers.get("Authorization");
  if (!auth?.startsWith("Bearer ")) return json({ error: "Please sign in again." }, 401);

  try {
    const body = await req.json();
    const action = String(body.action || "");

    if (action === "submit") {
      const prompt = String(body.prompt || "").trim();
      if (!prompt || prompt.length > 4000) {
        return json({ error: "Please provide a video brief between 1 and 4,000 characters." }, 400);
      }

      // JSON2Video photo reels support 15–90 seconds; free accounts are limited to 60 seconds.
      const requested = Number(body.duration) || 15;
      const length = Math.max(15, Math.min(60, requested));
      const aspect = String(body.aspect_ratio || "9:16");
      const format = aspect === "16:9" ? "horizontal" : aspect === "1:1" ? "square" : "vertical";
      const name = String(body.name || "VideoPilot AI advert").slice(0, 80);

      // Check the account balance before starting a paid-credit render.
      const estimate = await json2video("/reels", key, {
        method: "POST",
        body: JSON.stringify({
          type: "photo",
          idea: prompt,
          visual_direction: "Create a polished, realistic Kenyan small-business advertisement. Show the exact product or service in the brief; do not substitute unrelated products. Use a clear sequence of distinct scenes, attractive real-world photography, smooth pacing, readable subtitles, suitable background music and a natural voiceover. Keep the product central. " + name,
          language: "en",
          format,
          length,
          voice: "auto",
          pictures: "auto",
          style: "realistic",
          music: "auto",
          subtitles: "classic",
          emojis: "none",
          dry_run: true
        }),
      });
      if (!estimate.ok) {
        return json({ error: estimate.message, provider_status: estimate.status, provider_details: estimate.data }, 200);
      }
      const balance = Number(estimate.data.balance);
      const cost = Number(estimate.data.credits);
      if (Number.isFinite(balance) && Number.isFinite(cost) && balance < cost) {
        return json({
          error: "Your JSON2Video account does not have enough free credits for this video.",
          credits_required: cost,
          credits_available: balance,
          provider: "JSON2Video"
        });
      }

      const result = await json2video("/reels", key, {
        method: "POST",
        body: JSON.stringify({
          type: "photo",
          idea: prompt,
          visual_direction: "Create a polished, realistic Kenyan small-business advertisement. Show the exact product or service in the brief; do not substitute unrelated products. Use a clear sequence of distinct scenes, attractive real-world photography, smooth pacing, readable subtitles, suitable background music and a natural voiceover. Keep the product central. " + name,
          language: "en",
          format,
          length,
          voice: "auto",
          pictures: "auto",
          style: "realistic",
          music: "auto",
          subtitles: "classic",
          emojis: "none",
          client_request_id: crypto.randomUUID()
        }),
      });
      if (!result.ok) {
        // Return a readable JSON error instead of hiding the provider response behind a generic Edge Function error.
        return json({ error: result.message, provider_status: result.status, provider_details: result.data }, 200);
      }
      const reelId = result.data.reel?.id;
      if (!reelId) return json({ error: "JSON2Video accepted the request but did not return a reel ID.", provider_details: result.data }, 200);
      return json({
        project_id: reelId,
        reel_id: reelId,
        status: result.data.reel?.status || "running",
        credits_charged: result.data.reel?.credits?.charged ?? cost ?? null,
        credits_available: balance,
        provider: "JSON2Video",
        duration: length
      });
    }

    const reelId = String(body.project_id || body.reel_id || "");
    if (!/^r_[a-zA-Z0-9_-]{8,40}$/.test(reelId)) {
      return json({ error: "Invalid JSON2Video reel ID." }, 400);
    }

    if (action === "status" || action === "result") {
      const result = await json2video("/reels/" + encodeURIComponent(reelId), key);
      if (!result.ok) {
        return json({ error: result.message, provider_status: result.status, provider_details: result.data }, 200);
      }
      const reel = result.data.reel || {};
      const status = String(reel.status || "running").toLowerCase();
      if (action === "status") {
        return json({
          project_id: reelId,
          status,
          message: reel.error?.message || reel.error?.code || null,
          stage: reel.stage || null,
          credits_charged: reel.credits?.charged ?? null,
          warnings: reel.warnings || []
        });
      }
      const videoUrl = reel.video?.download_url || reel.video?.url || null;
      if (status !== "done" || !videoUrl) {
        return json({
          error: status === "error" ? (reel.error?.message || "Video rendering failed.") : "Your video is still rendering.",
          status,
          stage: reel.stage || null,
          provider_details: reel.error || null
        }, status === "error" ? 200 : 202);
      }
      return json({
        project_id: reelId,
        video_url: videoUrl,
        status,
        duration: reel.video?.duration || null,
        thumbnail: reel.video?.thumbnail || null,
        credits_charged: reel.credits?.charged ?? null,
        warnings: reel.warnings || []
      });
    }

    return json({ error: "Unknown action." }, 400);
  } catch (error) {
    return json({ error: error instanceof Error ? error.message : "Unexpected generation error." }, 500);
  }
});

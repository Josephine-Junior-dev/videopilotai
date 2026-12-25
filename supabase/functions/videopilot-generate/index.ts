// VideoPilot AI — secure fal.ai video generation proxy.
// Deploy as Supabase Edge Function: videopilot-generate
// Required Edge Function secret: FAL_KEY
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "POST required" }, 405);
  const key = Deno.env.get("FAL_KEY");
  if (!key) return json({ error: "Video generation is not configured. Add FAL_KEY to Supabase Edge Function secrets." }, 503);

  // Supabase's Edge Function gateway validates the user's JWT before this code runs.
  const auth = req.headers.get("Authorization");
  if (!auth?.startsWith("Bearer ")) return json({ error: "Please sign in again." }, 401);

  try {
    const body = await req.json();
    const model = "wan/v2.6/text-to-video";
    const action = String(body.action || "");
    const base = "https://queue.fal.run/" + model;

    if (action === "submit") {
      const prompt = String(body.prompt || "").trim();
      if (!prompt || prompt.length > 1500) return json({ error: "Video prompt must be between 1 and 1,500 characters." }, 400);
      const allowed = ["5", "10", "15"];
      const duration = allowed.includes(String(body.duration)) ? String(body.duration) : "10";
      const aspect = ["9:16", "1:1", "16:9"].includes(String(body.aspect_ratio)) ? String(body.aspect_ratio) : "9:16";
      const response = await fetch(base, {
        method: "POST",
        headers: { Authorization: "Key " + key, "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt,
          duration,
          aspect_ratio: aspect,
          resolution: "720p",
          enable_prompt_expansion: true,
          multi_shots: true,
          enable_safety_checker: true,
        }),
      });
      const data = await response.json();
      if (!response.ok) return json({ error: data.detail || data.message || "fal.ai rejected the generation request.", details: data }, response.status);
      return json({ request_id: data.request_id, status_url: data.status_url, response_url: data.response_url, model });
    }

    const requestId = String(body.request_id || "");
    if (!/^[a-zA-Z0-9-]{10,100}$/.test(requestId)) return json({ error: "Invalid generation request ID." }, 400);

    if (action === "status") {
      const response = await fetch(base + "/requests/" + encodeURIComponent(requestId) + "/status", {
        headers: { Authorization: "Key " + key },
      });
      const data = await response.json();
      if (!response.ok) return json({ error: data.detail || "Could not check generation status." }, response.status);
      return json(data);
    }

    if (action === "result") {
      const response = await fetch(base + "/requests/" + encodeURIComponent(requestId), {
        headers: { Authorization: "Key " + key },
      });
      const data = await response.json();
      if (!response.ok) return json({ error: data.detail || "Could not retrieve generated video." }, response.status);
      return json(data);
    }

    return json({ error: "Unknown action." }, 400);
  } catch (error) {
    return json({ error: error instanceof Error ? error.message : "Unexpected generation error." }, 500);
  }
});

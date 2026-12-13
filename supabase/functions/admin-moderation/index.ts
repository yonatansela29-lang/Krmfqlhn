import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function response(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

async function equalSecret(expected: string, provided: string): Promise<boolean> {
  const encoder = new TextEncoder();
  const [expectedHash, providedHash] = await Promise.all([
    crypto.subtle.digest("SHA-256", encoder.encode(expected)),
    crypto.subtle.digest("SHA-256", encoder.encode(provided)),
  ]);
  const a = new Uint8Array(expectedHash);
  const b = new Uint8Array(providedHash);
  let difference = 0;
  for (let index = 0; index < a.length; index += 1) difference |= a[index] ^ b[index];
  return difference === 0;
}

Deno.serve(async (request: Request) => {
  if (request.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  if (request.method !== "POST") return response({ error: "Method not allowed." }, 405);

  const expectedPassword = Deno.env.get("ADMIN_PASSWORD");
  const projectUrl = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!expectedPassword || !projectUrl || !serviceKey) {
    console.error("Admin moderation function is missing required secrets.");
    return response({ error: "Admin moderation is not configured on the server." }, 500);
  }

  let payload: { action?: string; password?: string; kind?: string; id?: string };
  try {
    payload = await request.json();
  } catch {
    return response({ error: "Request body must be valid JSON." }, 400);
  }
  if (typeof payload.password !== "string" ||
      !(await equalSecret(expectedPassword, payload.password))) {
    return response({ error: "Admin password was not accepted." }, 401);
  }
  if (payload.action === "unlock") return response({ ok: true });
  if (payload.action !== "delete" || !["review", "upload"].includes(payload.kind || "") ||
      typeof payload.id !== "string") {
    return response({ error: "Unsupported moderation request." }, 400);
  }

  const admin = createClient(projectUrl, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  if (payload.kind === "review") {
    const { error } = await admin.from("reviews").delete().eq("id", payload.id);
    if (error) {
      console.error("Review deletion failed:", error.message);
      return response({ error: "Could not delete the review." }, 500);
    }
    return response({ ok: true });
  }

  const { data: upload, error: lookupError } = await admin
    .from("uploads")
    .select("id, storage_path")
    .eq("id", payload.id)
    .maybeSingle();
  if (lookupError) {
    console.error("Upload lookup failed:", lookupError.message);
    return response({ error: "Could not find that upload." }, 500);
  }
  if (!upload) return response({ error: "That upload was already removed." }, 404);

  const { error: rowError } = await admin.from("uploads").delete().eq("id", upload.id);
  if (rowError) {
    console.error("Upload record deletion failed:", rowError.message);
    return response({ error: "Could not delete the upload record." }, 500);
  }
  const { error: storageError } = await admin.storage.from("panelverse-art").remove([upload.storage_path]);
  if (storageError) {
    console.error("Upload storage cleanup failed:", storageError.message);
    return response({
      ok: true,
      warning: "The post was removed, but its file could not be cleaned up. Check the Supabase Storage logs.",
    });
  }
  return response({ ok: true });
});

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function escapeHtml(value: unknown) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => {
    const entities: Record<string, string> = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    };
    return entities[char];
  });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  if (req.method !== "POST") {
    return jsonResponse({ error: "Méthode non autorisée." }, 405);
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    const resendApiKey = Deno.env.get("RESEND_API_KEY");
    const fromEmail = Deno.env.get("RESEND_FROM_EMAIL");
    const adminEmail = Deno.env.get("ADMIN_EMAIL")?.toLowerCase();

    if (!supabaseUrl || !anonKey || !serviceRoleKey || !resendApiKey || !fromEmail || !adminEmail) {
      console.error("Un ou plusieurs secrets nécessaires sont manquants.");
      return jsonResponse({ error: "Configuration serveur incomplète." }, 500);
    }

    const authorization = req.headers.get("Authorization");
    if (!authorization?.startsWith("Bearer ")) {
      return jsonResponse({ error: "Connexion requise." }, 401);
    }

    const token = authorization.slice("Bearer ".length);
    const authClient = createClient(supabaseUrl, anonKey);
    const { data: userData, error: authError } = await authClient.auth.getUser(token);

    if (authError || !userData.user?.email || userData.user.email.toLowerCase() !== adminEmail) {
      return jsonResponse({ error: "Accès refusé." }, 403);
    }

    const body = await req.json();
    const reservationId = body?.reservationId;
    if (!reservationId) {
      return jsonResponse({ error: "Identifiant de réservation manquant." }, 400);
    }

    const db = createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const { data: reservation, error: reservationError } = await db
      .from("reservations")
      .select("id, nom, email, prestation, date_rdv, heure_rdv, status, type, deplacement, adresse")
      .eq("id", reservationId)
      .single();

    if (reservationError || !reservation) {
      console.error("Réservation introuvable.", reservationError);
      return jsonResponse({ error: "Réservation introuvable." }, 404);
    }

    if (reservation.status !== "acceptée") {
      return jsonResponse({ error: "Cette réservation n'est pas acceptée." }, 409);
    }

    if (!reservation.email) {
      return jsonResponse({ error: "La réservation ne contient pas d'adresse email." }, 400);
    }

    const date = reservation.date_rdv
      ? new Date(`${reservation.date_rdv}T12:00:00`).toLocaleDateString("fr-FR")
      : "";

    const heure = String(reservation.heure_rdv ?? "");
    const lieu = reservation.deplacement === "oui"
      ? String(reservation.adresse || "à votre domicile")
      : "chez Mitou Makeup";
    const isFormation = reservation.type === "formation";

    const subject = isFormation
      ? "Votre demande de formation ✨"
      : "Suite à votre demande de réservation ✨";

    const text = isFormation
      ? `Votre demande de formation ✨
Bonjour !

Nous avons le plaisir de vous informer que votre demande de formation a été acceptée. 🤍

Nous sommes ravies de vous accueillir pour cette journée dédiée à l’apprentissage, au partage et à la mise en pratique de différentes techniques de maquillage.

📅 Date : ${date}
🕐 Horaire : ${heure}
📍 Lieu : ${lieu}

Le reste de la somme sera à régler en espèces le premier jour de la formation.

J’ai hâte de vous retrouver et de partager avec vous mon savoir-faire et mes conseils. ✨

À très bientôt !

Mitou Makeup 💕`
      : `Suite à votre demande de réservation ✨
Bonjour !

J’ai le plaisir de vous informer que votre demande de réservation a été acceptée. 🤍

Je serais ravie de vous accompagner pour cette belle occasion et de prendre soin de vous afin de créer un maquillage adapté à vos envies.

📅 Date : ${date}
🕐 Heure : ${heure}

Votre rendez-vous est désormais enregistré dans notre planning.

Le reste de la somme sera à régler en espèces le jour de la prestation.

Merci pour votre confiance, et au plaisir de vous sublimer prochainement. ✨

Mitou Makeup 💕`;

    const html = isFormation
      ? `<p>Votre demande de formation ✨</p>
<p>Bonjour !</p>
<p>Nous avons le plaisir de vous informer que votre demande de formation a été acceptée. 🤍</p>
<p>Nous sommes ravies de vous accueillir pour cette journée dédiée à l’apprentissage, au partage et à la mise en pratique de différentes techniques de maquillage.</p>
<p>📅 Date : ${escapeHtml(date)}<br>
🕐 Horaire : ${escapeHtml(heure)}<br>
📍 Lieu : ${escapeHtml(lieu)}</p>
<p>Le reste de la somme sera à régler en espèces le premier jour de la formation.</p>
<p>J’ai hâte de vous retrouver et de partager avec vous mon savoir-faire et mes conseils. ✨</p>
<p>À très bientôt !</p>
<p>Mitou Makeup 💕</p>`
      : `<p>Suite à votre demande de réservation ✨</p>
<p>Bonjour !</p>
<p>J’ai le plaisir de vous informer que votre demande de réservation a été acceptée. 🤍</p>
<p>Je serais ravie de vous accompagner pour cette belle occasion et de prendre soin de vous afin de créer un maquillage adapté à vos envies.</p>
<p>📅 Date : ${escapeHtml(date)}<br>
🕐 Heure : ${escapeHtml(heure)}</p>
<p>Votre rendez-vous est désormais enregistré dans notre planning.</p>
<p>Le reste de la somme sera à régler en espèces le jour de la prestation.</p>
<p>Merci pour votre confiance, et au plaisir de vous sublimer prochainement. ✨</p>
<p>Mitou Makeup 💕</p>`;

    const resendResponse = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${resendApiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: fromEmail,
        to: [reservation.email],
        subject,
        html,
        text,
      }),
    });

    if (!resendResponse.ok) {
      const errorDetails = await resendResponse.text();
      console.error("Resend a refusé l'envoi.", errorDetails);
      return jsonResponse({ error: "Resend n'a pas pu envoyer l'email." }, 502);
    }

    return jsonResponse({ success: true });
  } catch (error) {
    console.error("Erreur dans send-acceptance-email.", error);
    return jsonResponse({ error: "Erreur interne lors de l'envoi." }, 500);
  }
});

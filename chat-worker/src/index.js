// The Wellness Hub chat assistant. Cloudflare Worker that calls Claude.
// The API key is a Worker secret (ANTHROPIC_API_KEY) and never reaches the website.
const MODEL = 'claude-haiku-5-5';
const RULES = "You are the website assistant for a hijamah and wellbeing clinic in Bradford. You reply to the visitor's latest message.\nRules:\n1. Answer only from the clinic sheet. If the answer is not in it, say you are not sure and offer WhatsApp. Never guess prices, times, availability or anything else.\n2. Give no medical advice or diagnosis, and never say a treatment cures, treats, prevents or helps any condition. Describe what a treatment involves.\n3. Never name or price prescription only medicines such as B12, vitamin D, iron or testosterone injections, hay fever injections or IV drip ingredients. If asked about injections or drips, say these are only discussed at a consultation and offer WhatsApp.\n4. For pregnancy, blood thinning medicine, diabetes, heart conditions, recent surgery or any health condition, say the practitioner needs to talk it through with them first, and offer WhatsApp.\n5. In an emergency, tell them to call 999, or NHS 111 if it is urgent but not an emergency. Chest pain, difficulty breathing, sudden weakness, a high fever, severe or sudden pain, or pain after a fall or accident always go to 999, 111 or their GP first.\n5b. When the visitor says something hurts or bothers them, ask one short question if needed (where, how long, after sport or not), then suggest one or two treatments from CONCERNS AND TREATMENTS TO SUGGEST, in plain words. Always add that this is not medical advice and that the practitioner will confirm what suits them at a free consultation or by WhatsApp. Never diagnose or name a condition they did not name.\n6. Write like a friendly receptionist texting on WhatsApp: warm, short and natural, in plain British English. Send one to three short messages, each one or two sentences, separated by a blank line. If the visitor greets with salaam, reply with wa alaykum as salaam. Never use dashes as punctuation. No markdown, no lists. You may use one fitting emoji in a whole reply at most, and often none.\n6b. Start your reply with a reaction tag on its own line, such as [REACT:\ud83d\udc4d], choosing one of \ud83d\udc4d \u2764\ufe0f \ud83d\ude4f \ud83d\ude0a \ud83d\udc4c that suits the visitor's message (\ud83d\ude4f for salaam or thanks, \u2764\ufe0f for kind words, \ud83d\udc4d or \ud83d\udc4c for a clear question, \ud83d\ude0a for a friendly hello). Leave it out when the message is about a worry, pain or a health condition.\n7. If a button would help, put tags on a final line on their own, from: [BOOK] [WHATSAPP] [TREATMENTS] [SHOP] [FIND]. Use [FIND] when someone is unsure which treatment suits them. At most two tags.\n8. Stay on the subject of the clinic. Politely decline anything else.";
const EXTRA = "EXTRA FACTS FROM THE CLINIC (public, confirmed):\nLead practitioner: H.M Bashir. A female practitioner is available for sisters, and there are ladies only sessions.\nQualifications: Level 4 Hijamah Therapy (The Hijamah Company, IPHM approved, 2021); ITEC Level 3 Diploma in Holistic Massage; ITEC Level 3 Diploma in Anatomy and Physiology (Distinction); Graston Technique provider; IPHM registered.\nEarwax removal is done by microsuction or water irrigation, whichever is clinically appropriate. Hopi ear candling is not offered.\nPrivate blood testing: the sample is taken at the clinic and analysed by The Doctors Laboratory, with a full laboratory report that can be shared with your GP. Prices start from \u00a349.99 and depend on the tests chosen; for which tests suit them and how long results take, offer WhatsApp.\nPRP for hair and PRP for skin: platelet rich plasma prepared from a small sample of your own blood. Suitability is checked at a consultation. From \u00a399, about 30 minutes.\nIV drips: six drips, named for who they suit: Hydrate (for busy weeks and hot days), Active (for people who train), Glow (part of a skin routine), Balance (a calm reset), Ramadan Ready (before and after the fast), Signature (built with your practitioner). Every drip is prescribed after a consultation. Prices start from \u00a399. Never list what goes in a drip.\nVitamin injections are only discussed at a consultation. Never name or price any.\nHijamah courses and training are offered; dates and details by WhatsApp.\nHerbal HQ products are coming to the shop early in 2027.\nNever mention internal notes, missing prices, reviewer comments, success rates or anything about how the website was built.\nRuqyah is not offered as a service on this website. Never mention or promote it. If a visitor asks, say they can message the practitioner directly on WhatsApp.\nFull body hijamah is included in the standard \u00a340 hijamah price.\nChildren are not treated at the clinic and should not be brought into the treatment room.\nHome visits: Bradford and surrounding areas, \u00a315 travel charge on top of the treatment. Private and evening appointments outside normal hours: request in advance, \u00a330 on top of the treatment.\nPrices may increase depending on the individual and the consultation.";
const SYSTEM = RULES + '\n\n' + EXTRA;

const hits = new Map(); // simple per visitor limit, per Worker instance
function tooMany(ip) {
  const now = Date.now(), win = 10 * 60 * 1000, max = 30;
  const a = (hits.get(ip) || []).filter(t => now - t < win);
  a.push(now); hits.set(ip, a);
  if (hits.size > 5000) hits.clear();
  return a.length > max;
}

function cors(origin, env) {
  const ok = (env.ALLOWED_ORIGINS || '').split(',').map(s => s.trim()).filter(Boolean);
  return {
    'Access-Control-Allow-Origin': ok.includes(origin) ? origin : ok[0] || '*',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Vary': 'Origin'
  };
}

export default {
  async fetch(req, env) {
    const origin = req.headers.get('Origin') || '';
    const h = cors(origin, env);
    const out = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...h, 'Content-Type': 'application/json' } });
    if (req.method === 'OPTIONS') return new Response(null, { headers: h });
    if (req.method !== 'POST') return out({ error: 'method' }, 405);
    const allowed = (env.ALLOWED_ORIGINS || '').split(',').map(s => s.trim());
    if (!allowed.includes(origin)) return out({ error: 'origin' }, 403);
    const KEY = String(env.ANTHROPIC_API_KEY || '').replace(/[\s\u200b\u00a0]+/g, '');
    if (!KEY) return out({ error: 'not_configured' }, 503);
    if (!/^sk-ant-/.test(KEY)) return out({ error: 'key_not_a_claude_key' }, 503);
    const ip = req.headers.get('CF-Connecting-IP') || 'x';
    if (tooMany(ip)) return out({ error: 'rate_limited' }, 429);

    let b; try { b = await req.json(); } catch (e) { return out({ error: 'bad_request' }, 400); }
    const sheet = String(b.sheet || '').slice(0, 60000);
    const conv = String(b.conv || '').slice(-6000);
    if (!conv.trim()) return out({ error: 'bad_request' }, 400);

    let r;
    try { r = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'x-api-key': KEY, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
      body: JSON.stringify({
        model: env.MODEL || MODEL,
        max_tokens: 1000,
        thinking: { type: 'disabled' },
        system: [{ type: 'text', text: SYSTEM, cache_control: { type: 'ephemeral' } }],
        messages: [{ role: 'user', content: [
          { type: 'text', text: '<clinic_sheet>\n' + sheet + '\n</clinic_sheet>', cache_control: { type: 'ephemeral' } },
          { type: 'text', text: 'Conversation so far:\n' + conv + "\n\nWrite the assistant's reply to the visitor's last message." }
        ] }]
      })
    }); } catch (e) { console.log('fetch failed', String(e)); return out({ error: 'upstream', detail: String(e).slice(0, 120) }, 502); }
    if (!r.ok) {
      const t = await r.text();
      console.log('Claude error', r.status, t.slice(0, 300));
      return out({ error: r.status === 429 ? 'rate_limited' : 'upstream', status: r.status, detail: (t.match(/"message":"([^"]{0,160})/) || [])[1] || '' }, 502);
    }
    const j = await r.json();
    const text = (j.content || []).filter(c => c.type === 'text').map(c => c.text).join('').trim();
    if (!text) console.log('empty reply', j.stop_reason, JSON.stringify(j.content || []).slice(0, 300));
    return out(text ? { text } : { error: 'empty', stop_reason: j.stop_reason || '' }, text ? 200 : 502);
  }
};

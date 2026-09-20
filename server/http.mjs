import { createServer } from 'node:http';
import { timingSafeEqual, createHash } from 'node:crypto';

const digest = text => createHash('sha256').update(text).digest();
export function createApi({ hub,token }) {
  if (typeof token !== 'string' || token.length < 32) throw new Error('Verbindungsschlüssel muss mindestens 32 Zeichen haben.');
  const expected = digest('Bearer ' + token);
  return createServer(async (req,res) => {
    res.setHeader('Cache-Control','no-store'); res.setHeader('X-Content-Type-Options','nosniff');
    const reply = (status,data) => { res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' }); res.end(data === undefined ? undefined : JSON.stringify(data)); };
    try {
      if (!timingSafeEqual(expected,digest(req.headers.authorization ?? ''))) { reply(401,{ error:'Verbindungsschlüssel fehlt oder ist ungültig.' }); return; }
      const url = new URL(req.url,'http://localhost');
      const parts = url.pathname.split('/').filter(Boolean);
      let body = {};
      if (req.method === 'POST') {
        if (!(req.headers['content-type'] ?? '').startsWith('application/json')) { reply(415,{ error:'JSON erforderlich.' }); return; }
        let size=0; const chunks=[];
        for await (const chunk of req) { size+=chunk.length; if (size > 6*1024*1024) { reply(413,{ error:'Anfrage zu groß.' }); return; } chunks.push(chunk); }
        try { body=JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { reply(400,{ error:'Ungültiges JSON.' }); return; }
        if (!body || typeof body !== 'object' || Array.isArray(body)) { reply(400,{ error:'Ungültige Anfrage.' }); return; }
      }
      if (req.method === 'GET' && url.pathname === '/v1/info') reply(200,await hub.info());
      else if (req.method === 'GET' && url.pathname === '/v1/usage') reply(200,await hub.usage());
      else if (url.pathname === '/v1/sessions' && req.method === 'GET') reply(200,hub.store.list());
      else if (url.pathname === '/v1/sessions' && req.method === 'POST') reply(201,hub.store.public(await hub.store.create()));
      else if (parts[0] === 'v1' && parts[1] === 'sessions' && /^[a-f0-9-]{36}$/.test(parts[2] ?? '')) {
        const id = parts[2];
        if (parts.length === 3 && req.method === 'GET') {
          const s=hub.store.get(id);
          if (url.searchParams.get('after') === String(s.revision)) reply(204); else reply(200,hub.store.public(s));
        } else if (parts.length === 4 && parts[3] === 'turns' && req.method === 'POST') reply(202,await hub.turn(id,body));
        else if (parts.length === 4 && parts[3] === 'cancel' && req.method === 'POST') { await hub.cancel(id); reply(200,{ ok:true }); }
        else if (parts.length === 5 && parts[3] === 'proposals' && req.method === 'POST') reply(200,await hub.decision(id,parts[4],body.decision));
        else reply(404,{ error:'Endpunkt nicht gefunden.' });
      } else reply(404,{ error:'Endpunkt nicht gefunden.' });
    } catch (error) { if (!res.headersSent) reply(error.status ?? 400,{ error:error.message ?? 'Anfrage fehlgeschlagen.' }); }
  });
}

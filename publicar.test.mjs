// node --test   (Instagram simulado, nada sai para a internet)
import test from 'node:test'; import assert from 'node:assert/strict';
import { createServer } from 'node:http'; import { execFile } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, readdirSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join } from 'node:path';
const script = new URL('./publicar.mjs', import.meta.url).pathname;

async function cenario(posts, { falhaPublicar = false, status = 'FINISHED', falhaGuardar = false, guardarLento = false, aoGuardar = '', vezes = 1, extra = [] } = {}) {
  const pedidos = []; let n = 0, reservaNoEnvio = false;
  const d = mkdtempSync(join(tmpdir(), 'pub-')); mkdirSync(join(d, 'artes'));
  const srv = createServer(async (q, r) => {
    let b = ''; for await (const c of q) b += c;
    const u = new URL(q.url, 'http://x'); pedidos.push({ m: q.method, p: u.pathname, d: Object.fromEntries(new URLSearchParams(b)), auth: q.headers.authorization });
    const ok = (o, s = 200) => { r.writeHead(s, { 'content-type': 'application/json' }); r.end(JSON.stringify(o)); };
    if (u.pathname.endsWith('/media_publish')) reservaNoEnvio = readdirSync(d).some((f) => f.startsWith('guardado-'));
    if (u.pathname.endsWith('/media_publish')) return falhaPublicar ? ok({ error: { message: 'caiu' } }, 500) : ok({ id: 'midia1' });
    if (q.method === 'GET' && u.pathname === '/v27.0/1') return ok({ username: 'pokerqxb' });
    if (q.method === 'GET') return ok({ status_code: status });
    ok({ id: `c${++n}` });
  }).listen(0, '127.0.0.1');
  await new Promise((r) => srv.once('listening', r));
  for (const f of ['1.jpg', '2.jpg']) writeFileSync(join(d, 'artes', f), '');
  writeFileSync(join(d, 'fila.json'), JSON.stringify(posts));
  writeFileSync(join(d, 'guardar.sh'), `${guardarLento ? 'sleep 2\n' : ''}cp estado/a.json guardado-$(date +%s%N).json 2>/dev/null\n${aoGuardar}\nexit ${falhaGuardar ? 1 : 0}\n`);
  const env = { GUARDAR: 'guardar.sh', PATH: process.env.PATH, IG_ID: '1', IG_TOKEN: 'segredo', IMAGENS_URL: 'https://exemplo.test/a/', IG_API: `http://127.0.0.1:${srv.address().port}`, IG_ESPERA_MS: '1' };
  let r; for (let i = 0; i < vezes; i++) r = await new Promise((f) => execFile(process.execPath, [script, ...extra], { env, cwd: d }, (e, o, s) => f({ cod: e?.code ?? 0, saida: o + s })));
  srv.close(); const estado = {}; try { for (const f of readdirSync(join(d, 'estado'))) estado[f.slice(0, -5)] = JSON.parse(readFileSync(join(d, 'estado', f))); } catch { /* nada gravado */ }
  const guardados = readdirSync(d).filter((f) => f.startsWith('guardado-')).sort().map((f) => JSON.parse(readFileSync(join(d, f))));
  return { ...r, guardados, reservaNoEnvio, pedidos, estado, publicou: pedidos.filter((p) => p.p.endsWith('/media_publish')).length };
}
const agora = (min) => new Date(Date.now() + min * 60e3).toISOString();
const post = (o) => ({ id: 'a', quando: agora(-1), aprovado: true, imagens: ['1.jpg', '2.jpg'], legenda: 'Olá, ç', ...o });

test('aprovado e na hora: publica uma vez, mesmo rodando duas', async () => {
  const r = await cenario([post()], { vezes: 2 });
  assert.equal(r.publicou, 1); assert.equal(r.cod, 0); assert.equal(r.estado.a.midia, 'midia1');
  const m = r.pedidos.filter((p) => p.m === 'POST' && p.p === '/v27.0/1/media');
  assert.equal(m[0].d.image_url, 'https://exemplo.test/a/1.jpg'); assert.equal(m[2].d.children, 'c1,c2');
  assert.equal(m[2].d.caption, 'Olá, ç'); assert.equal(m[0].auth, 'Bearer segredo'); assert.doesNotMatch(r.saida, /segredo/);
});
test('sem aprovação, "true" em texto, futuro ou atrasado: não publica', async () => {
  const r = await cenario([post({ aprovado: false }), post({ id: 'b', aprovado: 'true' }), post({ id: 'c', quando: agora(5) }), post({ id: 'd', quando: agora(-400) })]);
  assert.equal(r.publicou, 0); assert.match(r.saida, /remarque/);
});
test('post malformado: não publica e acusa erro', async () => {
  const r = await cenario([post({ quando: '2020-01-01T10:00:00' }), post({ id: 'b', imagens: ['../x.jpg', '1.jpg'] }), post({ id: 'c', legenda: '' }), post({ id: 'd', imagens: ['1.jpg', '9.jpg'] }), post({ id: 'e' }), post({ id: 'e' })]);
  assert.equal(r.pedidos.length, 0); assert.equal(r.cod, 1);
});
test('falha no envio: não tenta de novo sozinho', async () => {
  const r = await cenario([post()], { falhaPublicar: true, vezes: 2 });
  assert.equal(r.publicou, 1); assert.equal(r.cod, 1); assert.equal(r.estado.a.situacao, 'enviando');
});
test('imagem recusada: não publica e pode tentar de novo', async () => {
  const r = await cenario([post()], { status: 'ERROR' }); assert.equal(r.publicou, 0); assert.equal(r.cod, 1); assert.deepEqual(r.estado, {});
});
test('reserva já está guardada quando o envio acontece', async () => {
  const r = await cenario([post()]);
  assert.equal(r.guardados.length, 1); assert.equal(r.guardados[0].situacao, 'enviando'); assert.ok(r.guardados[0].conteiner);
  assert.equal(r.reservaNoEnvio, true);
});
test('não conseguiu guardar a reserva: não publica e pede conferência', async () => {
  const r = await cenario([post()], { falhaGuardar: true }); assert.equal(r.publicou, 0); assert.equal(r.cod, 1); assert.equal(r.estado.a.situacao, 'enviando');
});
test('prazo vence durante o preparo: não publica', async () => {
  const r = await cenario([post({ quando: new Date(Date.now() - 6 * 3600e3 + 1500).toISOString() })], { guardarLento: true });
  assert.equal(r.guardados.length, 1); assert.equal(r.publicou, 0); assert.match(r.saida, /durante o preparo/);
});
test('mudanças trazidas do repositório durante o preparo são respeitadas', async () => {
  const b = await cenario([post(), post({ id: 'b' })], { aoGuardar: `echo '{"situacao":"publicado"}' > estado/b.json` });
  assert.equal(b.publicou, 1); assert.equal(b.estado.a.situacao, 'publicado'); assert.deepEqual(b.estado.b, { situacao: 'publicado' });
  const outra = await cenario([post()], { aoGuardar: `echo '{"situacao":"enviando","conteiner":"x"}' > estado/a.json` }); assert.equal(outra.publicou, 0);
  const revogado = await cenario([post()], { aoGuardar: `sed -i 's/"aprovado":true/"aprovado":false/' fila.json` }); assert.equal(revogado.publicou, 0);
});
const story = (o) => post({ story: true, imagens: ['1.jpg'], legenda: undefined, ...o });
test('story: envia uma imagem, sem legenda, com a mesma reserva', async () => {
  const r = await cenario([story()], { vezes: 2 });
  assert.equal(r.publicou, 1); assert.equal(r.cod, 0); assert.equal(r.reservaNoEnvio, true); assert.equal(r.estado.a.situacao, 'publicado');
  const m = r.pedidos.filter((p) => p.m === 'POST' && p.p === '/v27.0/1/media');
  assert.deepEqual(m.map((p) => p.d), [{ media_type: 'STORIES', image_url: 'https://exemplo.test/a/1.jpg' }]);
  assert.equal(r.pedidos.at(-1).d.creation_id, 'c1');
});
test('story malformado, sem aprovação ou no futuro: não chama a API', async () => {
  const r = await cenario([story({ imagens: ['1.jpg', '2.jpg'] }), story({ id: 'b', legenda: 'x' }), story({ id: 'c', story: 'true' }), story({ id: 'd', aprovado: false }), story({ id: 'e', quando: agora(5) }), post({ id: 'f', imagens: ['1.jpg'] })]);
  assert.equal(r.pedidos.length, 0); assert.equal(r.cod, 1); assert.equal(r.saida.match(/inválidas|não tem legenda|true ou false/g).length, 4);
});
test('mesma legenda em posts diferentes: publica os dois', async () => { const r = await cenario([post(), post({ id: 'b' })]); assert.equal(r.publicou, 2); });
test('ensaio não chama a API', async () => { const r = await cenario([post()], { extra: ['--ensaio'] }); assert.equal(r.pedidos.length, 0); assert.match(r.saida, /sairia agora/); });
test('verificar não publica', async () => { const r = await cenario([post()], { extra: ['--verificar'] }); assert.equal(r.cod, 0); assert.equal(r.publicou, 0); assert.match(r.saida, /@pokerqxb/); });

// Publica no Instagram os carrosséis e stories aprovados cuja hora chegou. Node 22+, sem dependências.
// Uso: node publicar.mjs               publica o que estiver aprovado e na hora
//      node publicar.mjs --ensaio      mostra o que sairia, sem chamar a API
//      node publicar.mjs --verificar   confere o token e se o Instagram consegue ler as artes, sem publicar
// Ambiente: IG_ID, IG_TOKEN, IMAGENS_URL (endereço público da pasta das artes) e
//           GUARDAR (script que envia a pasta estado/ ao repositório; falha se não conseguir).
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

const env = (n, padrao) => { const v = process.env[n] || padrao; if (!v) throw new Error(`falta a variável ${n}`); return v; };
const ensaio = process.argv.includes('--ensaio'), verificar = process.argv.includes('--verificar');
const API = env('IG_API', 'https://graph.facebook.com') + '/v27.0';
const ESPERA = Number(env('IG_ESPERA_MS', '15000')), ATRASO_MAX = 6 * 3600e3;
const IMAGEM = /^[\w-]+\.jpg$/;
const dormir = (ms) => new Promise((r) => setTimeout(r, ms));

const ler = (arq) => JSON.parse(readFileSync(arq, 'utf8'));
const fila = ler('fila.json');
// Um arquivo por post: registrar um nunca apaga o registro de outro.
const registro = (id) => (existsSync(`estado/${id}.json`) ? ler(`estado/${id}.json`) : null);
const marcar = (id, dados) => {
  mkdirSync('estado', { recursive: true });
  writeFileSync(`estado/${id}.json`, JSON.stringify({ ...dados, em: new Date().toISOString() }, null, 2) + '\n');
};
const atraso = (post) => Date.now() - Date.parse(post.quando);

async function chamar(metodo, caminho, dados = {}) {
  const url = new URL(`${API}/${caminho}`);
  const opcoes = { method: metodo, headers: { Authorization: `Bearer ${env('IG_TOKEN')}` }, signal: AbortSignal.timeout(60e3) };
  if (metodo === 'GET') url.search = new URLSearchParams(dados); else opcoes.body = new URLSearchParams(dados);
  const r = await fetch(url, opcoes);
  const corpo = await r.json().catch(() => ({}));
  if (!r.ok || corpo.error) throw new Error(`${metodo} ${caminho}: ${r.status} ${corpo.error?.message ?? ''}`);
  return corpo;
}

async function aguardar(id) {
  for (let i = 0; i < 20; i++) {
    const { status_code: s } = await chamar('GET', id, { fields: 'status_code' });
    if (s === 'FINISHED') return;
    if (s !== 'IN_PROGRESS') throw new Error(`contêiner ${id}: ${s}`);
    await dormir(ESPERA);
  }
  throw new Error(`contêiner ${id}: não ficou pronto a tempo`);
}

const endereco = (img) => `${env('IMAGENS_URL').replace(/\/$/, '')}/${img}`;

async function preparar(post) {
  const ig = env('IG_ID');
  if (post.story) return (await chamar('POST', `${ig}/media`, { media_type: 'STORIES', image_url: endereco(post.imagens[0]) })).id;
  const itens = [];
  for (const img of post.imagens) itens.push((await chamar('POST', `${ig}/media`, { image_url: endereco(img), is_carousel_item: 'true' })).id);
  for (const id of itens) await aguardar(id);
  return (await chamar('POST', `${ig}/media`, { media_type: 'CAROUSEL', children: itens.join(','), caption: post.legenda })).id;
}

async function publicar(post) {
  const id = await preparar(post);
  await aguardar(id);
  // A reserva vai para o repositório antes do envio e nunca é desfeita aqui: em qualquer dúvida,
  // o post fica para conferência em vez de sair duas vezes.
  marcar(post.id, { situacao: 'enviando', conteiner: id });
  execFileSync('bash', [env('GUARDAR')], { stdio: 'inherit', timeout: 120e3 });
  // Guardar também traz o que mudou no repositório: confere de novo a reserva, a aprovação e o horário.
  if (registro(post.id)?.conteiner !== id) throw new Error('outra execução registrou este post');
  if (JSON.stringify(ler('fila.json').find((p) => p.id === post.id)) !== JSON.stringify(post)) throw new Error('o post mudou na fila durante o preparo');
  if (atraso(post) > ATRASO_MAX) throw new Error('passou de 6 horas do horário durante o preparo, remarque');
  const midia = await chamar('POST', `${env('IG_ID')}/media_publish`, { creation_id: id });
  marcar(post.id, { situacao: 'publicado', midia: midia.id });
}

function invalido(p) {
  if (typeof p.id !== 'string' || !/^[\w-]+$/.test(p.id) || fila.filter((x) => x.id === p.id).length > 1) return 'id inválido ou repetido';
  if (Number.isNaN(Date.parse(p.quando)) || !/(Z|[+-]\d\d:\d\d)$/.test(p.quando)) return 'data inválida ou sem fuso';
  if (p.story !== undefined && typeof p.story !== 'boolean') return 'story deve ser true ou false';
  const [min, max] = p.story ? [1, 1] : [2, 10];
  if (!Array.isArray(p.imagens) || p.imagens.length < min || p.imagens.length > max || !p.imagens.every((i) => IMAGEM.test(i))) return 'imagens inválidas';
  if (p.story && p.legenda !== undefined) return 'story não tem legenda';
  if (!p.story && (typeof p.legenda !== 'string' || !p.legenda.trim() || p.legenda.length > 2200)) return 'legenda vazia ou longa demais';
  const falta = p.imagens.find((i) => !existsSync(`artes/${i}`));
  return falta ? `falta artes/${falta}` : null;
}

let falhas = 0;
const erro = (m) => { falhas++; console.error(m); };
if (verificar) {
  const { username } = await chamar('GET', env('IG_ID'), { fields: 'username' });
  const { id } = await chamar('POST', `${env('IG_ID')}/media`, { image_url: endereco('teste.jpg'), is_carousel_item: 'true' });
  await aguardar(id);
  console.log(`conta @${username} acessível e imagem lida pelo Instagram; nada foi publicado`);
} else for (const post of fila) {
  const motivo = invalido(post), feito = motivo ? null : registro(post.id);
  if (motivo) { erro(`${post.id}: ${motivo}`); continue; }
  if (feito?.situacao === 'publicado') continue;
  if (feito) { erro(`${post.id}: envio sem confirmação, confira no Instagram e apague estado/${post.id}.json para tentar de novo`); continue; }
  if (post.aprovado !== true) { console.log(`${post.id}: aguardando aprovação`); continue; }
  if (atraso(post) < 0) { console.log(`${post.id}: agendado para ${post.quando}`); continue; }
  if (atraso(post) > ATRASO_MAX) { erro(`${post.id}: passou mais de 6 horas do horário, remarque`); continue; }
  if (ensaio) { console.log(`${post.id}: sairia agora`); continue; }
  try { await publicar(post); console.log(`${post.id}: publicado`); } catch (e) { erro(`${post.id}: ${e.message}`); }
}
process.exitCode = falhas ? 1 : 0;

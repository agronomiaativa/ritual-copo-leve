/* ============ ESTADO ============ */
const START = { areas: [], barriers: [], goals: [], weight: null, height: null, target: null };
const KEY = 'rcl_v2';
const store = {
  get(k) { try { return JSON.parse(sessionStorage.getItem(k)); } catch (e) { return null; } },
  set(k, v) { try { sessionStorage.setItem(k, JSON.stringify(v)); } catch (e) {} },
};
const S = Object.assign({}, START, store.get(KEY) || {});
const save = () => store.set(KEY, S);
/* começar o teste sempre do zero: nenhuma resposta, nome ou medida pré-preenchida */
const zerar = () => { Object.keys(S).forEach(k => delete S[k]); Object.assign(S, START, { areas: [], barriers: [], goals: [] }); save(); };
let idx = 0, exitReason = null, locked = false, raf = 0, obs = null;

const $ = id => document.getElementById(id);
const app = $('app');
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const nome = () => esc(S.name || '');
const comNome = (frase) => S.name ? `${nome()}, ${frase}` : frase.charAt(0).toUpperCase() + frase.slice(1);
const num = (n, d = 1) => Number(n).toLocaleString('pt-BR', { maximumFractionDigits: d });
const kg = n => `${num(n)} kg`;
const brl = n => Number(n).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', minimumFractionDigits: Number.isInteger(n) ? 0 : 2 }).replace(/ /g, ' ');
const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const senior = () => S.age === '60+';
const over40 = () => ['40-49', '50-59', '60+'].includes(S.age);

/* ============ RASTREAMENTO (sem dados de saúde) ============ */
if (/^\d{5,20}$/.test(CONFIG.metaPixelId)) {
  !function (f, b, e, v, n, t, s) { if (f.fbq) return; n = f.fbq = function () { n.callMethod ? n.callMethod.apply(n, arguments) : n.queue.push(arguments); }; if (!f._fbq) f._fbq = n; n.push = n; n.loaded = !0; n.version = '2.0'; n.queue = []; t = b.createElement(e); t.async = !0; t.src = v; s = b.getElementsByTagName(e)[0]; s.parentNode.insertBefore(t, s); }(window, document, 'script', 'https://connect.facebook.net/en_US/fbevents.js');
  fbq('set', 'autoConfig', false, CONFIG.metaPixelId);
  fbq('init', CONFIG.metaPixelId);
  fbq('track', 'PageView');
}
const track = (ev, data, custom) => { try { if (window.fbq) fbq(custom ? 'trackCustom' : 'track', ev, data || {}); } catch (e) {} };
const seen = new Set(store.get('rcl_seen') || []);
function once(id, fn) { if (seen.has(id)) return; seen.add(id); store.set('rcl_seen', [...seen]); fn(); }

/* UTMs guardados para não se perderem se a página recarregar */
(() => {
  const q = new URLSearchParams(location.search), keep = {};
  q.forEach((v, k) => { if (/^(utm_\w+|fbclid|gclid|ttclid|src|sck)$/.test(k)) keep[k] = v; });
  if (Object.keys(keep).length) store.set('rcl_utm', keep);
})();

/* ============ IMC ============
   Adultas: faixas da OMS. 60 anos ou mais: faixas do SISVAN (Ministério da Saúde).
   O valor é arredondado antes de classificar, para o número e o rótulo nunca discordarem. */
const r1 = n => Math.round((n + 1e-9) * 10) / 10;
const imcDe = (peso, altCm) => r1(peso / Math.pow(altCm / 100, 2));
const imc = () => imcDe(S.weight, S.height);
function faixaIMC(b, idoso) {
  if (idoso) return b <= 22 ? { i: 0, n: 'Baixo peso' } : b < 27 ? { i: 1, n: 'Peso adequado' } : { i: 2, n: 'Sobrepeso' };
  if (b < 18.5) return { i: 0, n: 'Abaixo do peso' };
  if (b < 25) return { i: 1, n: 'Peso adequado' };
  if (b < 30) return { i: 2, n: 'Sobrepeso' };
  return { i: 3, n: b < 35 ? 'Obesidade grau I' : b < 40 ? 'Obesidade grau II' : 'Obesidade grau III' };
}
const ESCALA = {
  adulta: { lim: [15, 18.5, 25, 30, 45], lb: ['Abaixo', 'Adequado', 'Sobrepeso', 'Obesidade'], cor: ['#7FB7DE', '#4CAF7A', '#F2B64A', '#DD7A4A'] },
  idosa: { lim: [16, 22.05, 27, 40], lb: ['Baixo peso', 'Adequado', 'Sobrepeso'], cor: ['#7FB7DE', '#4CAF7A', '#F2B64A'] },
};
function posGauge(b, idoso) {
  const e = idoso ? ESCALA.idosa : ESCALA.adulta, i = faixaIMC(b, idoso).i, n = e.lb.length;
  const f = Math.max(0.06, Math.min(0.94, (b - e.lim[i]) / (e.lim[i + 1] - e.lim[i])));
  return (i + f) / n * 100;
}
/* menor peso que ainda fica na faixa adequada */
function pesoMinimo() {
  const alvo = senior() ? 22.1 : 18.5, h = Math.pow(S.height / 100, 2);
  let p = Math.ceil(alvo * h * 10) / 10;
  while (imcDe(p, S.height) < alvo) p = r1(p + 0.1);
  return p;
}

/* ============ TRIAGEM ============ */
const SAIDAS = {
  menor: { ic: '🌱', t: 'Este teste é para maiores de 18 anos.', p: 'Seu corpo ainda está em formação, e qualquer mudança de alimentação precisa do acompanhamento de um adulto e de um profissional de saúde.' },
  abaixo: { ic: '🌿', t: 'Pelos seus dados, seu corpo não pede perda de peso.', p: 'Seu IMC está abaixo da faixa adequada. Um plano que aumenta a saciedade não é indicado agora. Procure um médico ou nutricionista para entender o motivo.' },
};
function barreira() {
  if (S.age === 'menor') return 'menor';
  if (S.medidas && faixaIMC(imc(), senior()).i === 0) return 'abaixo';
  return null;
}

/* ============ CONTEÚDO ============ */
const GOALS = [
  { v: 'desinchar', ic: '🎈', t: 'Sentir a barriga mais leve' },
  { v: 'doce', ic: '🍫', t: 'Parar de beliscar doce à tarde' },
  { v: 'roupas', ic: '👖', t: 'Voltar a gostar das minhas roupas' },
  { v: 'energia', ic: '⚡', t: 'Ter mais disposição no dia a dia' },
  { v: 'fotos', ic: '📸', t: 'Voltar a sair nas fotos' },
];
const VERSOES = {
  desinchar: { n: 'Copo Barriga Leve', img: 'copo-leve.jpg', d: 'Para quem sente a barriga estufada. Leva gengibre e hortelã, e entra 20 minutos antes do almoço e do jantar.' },
  saciedade: { n: 'Copo Saciedade', img: 'copo-anti.jpg', d: 'Para quem perde o controle no fim da tarde. Um copo antes do almoço e outro às 16h, na hora exata em que a vontade de doce costuma aparecer.' },
  constancia: { n: 'Copo Constância', img: 'copo-const.jpg', d: 'Para quem começa animada e para na segunda semana. Três ingredientes, um copo por dia, antes da maior refeição.' },
};
function versaoId() {
  if (S.priority === 'desinchar') return 'desinchar';
  if (S.priority === 'doce') return 'saciedade';
  const p = { desinchar: 0, saciedade: 0, constancia: 0 };
  p.desinchar += S.bloat === 'diario' ? 3 : S.bloat === 'noite' ? 1 : 0;
  p.saciedade += S.barriers.includes('fome') ? 3 : 0;
  p.constancia += ['sanfona', 'desisto', 'tudo'].includes(S.tries) ? 2 : 0;
  p.constancia += (S.barriers.includes('manter') ? 1 : 0) + (S.barriers.includes('tempo') ? 1 : 0);
  if (S.goals.includes('desinchar')) p.desinchar++;
  if (S.goals.includes('doce')) p.saciedade++;
  return ['constancia', 'saciedade', 'desinchar'].reduce((a, b) => p[b] > p[a] ? b : a);
}
const versao = () => VERSOES[versaoId()];
const ESPELHO = {
  espelho: 'Você quer se olhar no espelho e se reconhecer de novo.',
  roupas: 'Você quer abrir o guarda-roupa e escolher o que gosta de vestir.',
  saude: 'Você quer chegar aos próximos exames sabendo que está se cuidando.',
  cansaco: 'Você quer terminar o dia com energia sobrando para você.',
};
const ENCAIXE = {
  fora: 'Você trabalha fora, então o copo fica preso à refeição que você faz em casa. Nos dias corridos, vale o jantar.',
  casa: 'Você trabalha em casa, então o copo entra antes do almoço, com o liquidificador já na bancada.',
  familia: 'Você cuida da casa, então o copo entra enquanto a comida da família termina no fogão.',
  corrida: 'Cada dia seu é de um jeito, então o gatilho é a refeição, e o horário pode mudar.',
};
const OBJ = {
  fome: ['“A fome da tarde ganha de mim”', 'O plano tem um lanche planejado para as 16h, e na versão Saciedade um segundo copo entra justamente nesse horário.'],
  gastei: ['“Já gastei e não deu em nada”', `Você tem ${CONFIG.garantiaDias} dias para testar. Se não servir para a sua rotina, pede o dinheiro de volta, sem justificar.`],
  bolso: ['“Precisa caber no meu bolso”', `É um pagamento único de ${brl(CONFIG.preco)}. Os ingredientes são de mercado e cada copo sai por ${CONFIG.custoCopo}.`],
  manter: ['“Eu nunca consigo manter”', 'É uma missão pequena por dia, com check. Errou um dia? Você volta para a página do dia e segue, sem recomeçar do zero.'],
  tempo: ['“Não tenho tempo”', 'O copo leva 2 minutos, e dá para levar o pó medido num potinho. O prato é montado com comida comum, sem contar calorias.'],
};
const FOCO = {
  desinchar: 'Reduzir o que deixa a barriga pesada depois de comer',
  doce: 'Chegar ao fim da tarde com menos vontade de doce',
  roupas: 'Criar constância para voltar às roupas de que você gosta',
  energia: 'Organizar as refeições para o dia render mais',
  fotos: 'Retomar a vontade de se arrumar e aparecer',
};

/* ============ COMPONENTES ============ */
const optHtml = (o, on, m) => `<button type="button" class="opt ${on ? 'on' : ''}" data-v="${o.v}" aria-pressed="${!!on}">${o.ic ? `<span class="ic" aria-hidden="true">${o.ic}</span>` : ''}<span>${o.t}${o.s ? `<small>${o.s}</small>` : ''}</span>${m ? '<span class="chk" aria-hidden="true">✓</span>' : ''}</button>`;
const foot = (label, dis) => `<div class="foot"><button type="button" class="cta" id="go" ${dis ? 'disabled' : ''}>${label}</button></div>`;
const bindGo = (fn) => { $('go').onclick = () => { if (!locked) (fn || next)(); }; };
const title = (t, sub) => `<h2 tabindex="-1">${t}</h2>${sub ? `<p class="sub">${sub}</p>` : ''}`;

function single(t, options, key, sub, pre = '') {
  return {
    html: pre + title(t, sub) + `<div class="opts">${options.map(o => optHtml(o, S[key] === o.v)).join('')}</div>`,
    mount() {
      app.querySelectorAll('.opt').forEach(b => b.onclick = () => {
        if (locked) return;
        locked = true;
        S[key] = b.dataset.v; save();
        app.querySelectorAll('.opt').forEach(x => { const on = x === b; x.classList.toggle('on', on); x.setAttribute('aria-pressed', on); });
        setTimeout(next, 220);
      });
    },
  };
}
function multi(t, options, key, { grid, exclusive, sub } = {}) {
  return {
    html: title(t, sub || 'Pode marcar mais de uma') + `<div class="${grid ? 'grid2' : 'opts'}">${options.map(o => optHtml(o, S[key].includes(o.v), true)).join('')}</div>` + foot('Continuar', !S[key].length),
    mount() {
      app.querySelectorAll('.opt').forEach(b => b.onclick = () => {
        const v = b.dataset.v, has = S[key].includes(v);
        if (v === exclusive) S[key] = has ? [] : [v];
        else S[key] = has ? S[key].filter(x => x !== v) : S[key].filter(x => x !== exclusive).concat(v);
        save();
        app.querySelectorAll('.opt').forEach(x => { const on = S[key].includes(x.dataset.v); x.classList.toggle('on', on); x.setAttribute('aria-pressed', on); });
        $('go').disabled = !S[key].length;
      });
      bindGo();
    },
  };
}
const info = (ic, t, body, cta) => ({ html: `<div class="info">${ic ? `<div class="big" aria-hidden="true">${ic}</div>` : ''}${title(t)}${body}</div>` + foot(cta), mount() { bindGo(); } });

function number(t, key, unit, min, max, { sub, check, parse, base = () => 70 } = {}) {
  return {
    html: title(t, sub) + `<div class="num"><div class="num-val"><input id="nv" type="text" inputmode="decimal" autocomplete="off" aria-label="${t}" value="${S[key] == null ? '' : num(S[key])}"><em>${unit}</em></div><div class="steppers"><button type="button" data-d="-5" aria-label="Menos 5">−5</button><button type="button" data-d="-1" aria-label="Menos 1">−1</button><button type="button" data-d="1" aria-label="Mais 1">+1</button><button type="button" data-d="5" aria-label="Mais 5">+5</button></div><div class="pill" id="gp" aria-live="polite"></div></div>` + foot('Continuar'),
    mount() {
      const inp = $('nv'), pill = $('gp');
      const read = () => { let v = parseFloat(inp.value.trim().replace(',', '.')); if (parse) v = parse(v); return r1(v); };
      const upd = () => {
        if (!inp.value.trim()) { pill.textContent = ''; pill.classList.remove('err'); $('go').disabled = true; return; }
        const v = read(), ok = /^\d+([.,]\d+)?$/.test(inp.value.trim()) && v >= min && v <= max;
        let r = ok ? { ok: true, t: '' } : { ok: false, t: `Digite um valor entre ${num(min)} e ${num(max)} ${unit}` };
        if (ok) { S[key] = v; if (check) r = check(v); }
        pill.textContent = r.t; pill.classList.toggle('err', !r.ok); $('go').disabled = !r.ok;
        if (r.ok) save();
      };
      app.querySelectorAll('.steppers button').forEach(b => b.onclick = () => {
        const b0 = isNaN(read()) ? (S[key] ?? base()) : read(), b1 = inp.value.trim() ? b0 + Number(b.dataset.d) : b0;
        inp.value = num(Math.min(max, Math.max(min, r1(b1)))).replace('.', ''); upd();
      });
      inp.oninput = upd;
      inp.onfocus = () => inp.select();
      inp.onkeydown = e => { if (e.key === 'Enter' && !$('go').disabled) $('go').click(); };
      upd(); bindGo();
    },
  };
}
const depo = d => `<div class="card quote">${d.foto ? `<img src="${esc(d.foto)}" alt="">` : ''}<p>“${esc(d.texto)}”</p><b>${esc(d.nome)}</b></div>`;

/* ============ TELAS ============ */
const STEPS = [
  /* 0 */ () => ({
    hero: true,
    html: `<div class="hero"><span class="tag">Teste gratuito · 2 minutos</span>
      <h1 tabindex="-1">Qual copo de <span class="hl">${CONFIG.custoCopo}</span> segura a sua fome das 4 da tarde?</h1>
      <img src="assets/hero.jpg" width="1000" height="563" alt="Mulher na cozinha segurando um copo com a mistura cremosa" fetchpriority="high">
      <p class="sub">Um ritual de 2 minutos antes da refeição, com ingredientes de mercado. Responda e veja qual das 3 versões combina com você.</p>
      <button type="button" class="cta" id="go">Descobrir o meu copo</button>
      <div class="ticks"><span>Resultado na hora</span><span>Feito para mulheres 40+</span></div>
      <p class="legal">Conteúdo educativo, sem finalidade de diagnóstico. Imagens ilustrativas.<br><a href="privacidade.html">Privacidade</a> · <a href="termos.html">Termos</a></p></div>`,
    mount() { bindGo(() => { zerar(); next(); }); },
  }),
  /* 1 */ () => single('Qual é a sua faixa de idade?', [
    { v: '40-49', ic: '🌺', t: '40 a 49 anos' }, { v: '50-59', ic: '🌷', t: '50 a 59 anos' }, { v: '60+', ic: '🌻', t: '60 anos ou mais' }, { v: '18-39', ic: '🌸', t: '18 a 39 anos' }, { v: 'menor', ic: '🌱', t: 'Menos de 18 anos' },
  ], 'age', 'A idade muda a forma correta de ler o seu IMC'),
  /* 2 */ () => multi('Onde você mais sente o corpo diferente?', [
    { v: 'barriga', ic: '🎈', t: 'Barriga' }, { v: 'cintura', ic: '👗', t: 'Cintura' }, { v: 'bracos', ic: '💪', t: 'Braços' }, { v: 'coxas', ic: '🦵', t: 'Quadril e coxas' }, { v: 'rosto', ic: '😊', t: 'Rosto' }, { v: 'todo', ic: '✨', t: 'Corpo todo' },
  ], 'areas', { grid: true, exclusive: 'todo' }),
  /* 3 */ () => over40()
    ? info('🤝', 'Você come parecido, e o corpo responde diferente.', `<p>Estudos que acompanharam mulheres na transição da menopausa mostram mais gordura se acumulando na <b>região da barriga</b> nessa fase.</p><p>Seu corpo mudou as regras. Faz sentido a sua rotina mudar junto, começando por um passo pequeno.</p>`, 'Isso explica muita coisa')
    : info('🤝', 'A correria também pesa na balança.', `<p>Almoço rápido, tarde longa e cansaço no fim do dia formam a receita perfeita para beliscar sem perceber.</p><p>Você pode começar por um passo pequeno, que cabe no dia que você já tem.</p>`, 'Faz sentido'),
  /* 4 */ () => ({
    html: title('Como podemos chamar você?', 'Seu resultado sai com o seu nome') + `<input class="text" id="nm" maxlength="24" autocomplete="given-name" aria-label="Seu primeiro nome" placeholder="Seu primeiro nome" value="${esc(S.name || '')}">` + foot('Continuar', true),
    mount() {
      const i = $('nm'), clean = () => i.value.trim().split(/\s+/)[0].replace(/[^\p{L}'’-]/gu, '');
      const upd = () => { $('go').disabled = clean().length < 2; };
      i.oninput = upd; upd();
      i.onkeydown = e => { if (e.key === 'Enter' && !$('go').disabled) $('go').click(); };
      bindGo(() => { const v = clean().toLocaleLowerCase('pt-BR'); S.name = v.charAt(0).toLocaleUpperCase('pt-BR') + v.slice(1); save(); next(); });
    },
  }),
  /* 5 */ () => single(comNome('o que mais incomoda você hoje?'), [
    { v: 'espelho', ic: '🪞', t: 'O espelho', s: 'Sinto falta de me reconhecer' }, { v: 'roupas', ic: '👗', t: 'As roupas', s: 'Escolho o que esconde, e não o que eu gosto' }, { v: 'saude', ic: '🩺', t: 'A saúde', s: 'Os próximos exames me preocupam' }, { v: 'cansaco', ic: '🔋', t: 'O cansaço', s: 'Chego no fim do dia sem nada sobrando' },
  ], 'pain'),
  /* 6 */ () => single('O que aconteceu nas outras vezes que você tentou?', [
    { v: 'sanfona', ic: '🔁', t: 'Perdi peso, e ele voltou' }, { v: 'desisto', ic: '📉', t: 'Comecei animada e parei na segunda semana' }, { v: 'tudo', ic: '😩', t: 'Tentei de tudo um pouco, e nada ficou' }, { v: 'nunca', ic: '✨', t: 'Ainda não tentei para valer' },
  ], 'tries'),
  /* 7 */ () => info('⏰', comNome('a fome das 4 da tarde começa no almoço.'), `<p>Quando a refeição passa rápido pelo estômago, a saciedade vai embora cedo. O corpo pede energia fácil, e o doce ganha a disputa.</p><p>O ritual age <b>antes do prato</b>: um copo com fibras que formam um gel no estômago e fazem a refeição sustentar por mais tempo.</p>`, 'Quero entender melhor'),
  /* 8 */ () => multi('O que mais atrapalha você hoje?', [
    { v: 'fome', ic: '🍫', t: 'Fome e vontade de doce no fim da tarde' }, { v: 'manter', ic: '📉', t: 'Não consigo manter por muito tempo' }, { v: 'tempo', ic: '⏰', t: 'Não tenho tempo para comida separada' }, { v: 'gastei', ic: '💸', t: 'Já gastei com o que não funcionou' }, { v: 'bolso', ic: '👛', t: 'Precisa caber no meu bolso' },
  ], 'barriers'),
  /* 9 */ () => info('', 'E se desta vez fosse mais simples?', `<img src="assets/mercado.jpg" width="900" height="506" alt="Aveia, chia, canela, banana e limão sobre a mesa" loading="lazy"><div class="vs"><div class="card"><h4>Começar outra dieta</h4><ul><li>Passar fome e contar calorias</li><li>Cortar tudo de uma vez</li><li>Recomeço toda segunda-feira</li></ul></div><div class="card good"><h4>Ritual do Copo Leve</h4><ul><li>Um copo de 2 minutos antes da refeição</li><li>Um hábito pequeno por dia</li><li>Ingredientes de mercado, ${CONFIG.custoCopo} por copo</li></ul></div></div>`, 'Esse eu consigo fazer'),
  /* 10 */ () => multi('O que você quer sentir nas próximas semanas?', GOALS, 'goals'),
  /* 11 */ () => single('Com que frequência sua barriga fica estufada?', [
    { v: 'diario', ic: '😣', t: 'Quase todo dia' }, { v: 'noite', ic: '😐', t: 'À noite ou depois de comer' }, { v: 'raro', ic: '😊', t: 'Raramente' },
  ], 'bloat'),
  /* 12 */ () => info('', comNome('veja o copo no seu dia'), `<div class="checks"><span>1 ou 2 copos por dia</span><span>2 minutos</span><span>20 min antes de comer</span></div><div class="card steps"><div class="stp"><span class="n">1</span><div><b>Você bate e bebe</b><span class="t">Fibra, especiarias e água, 20 minutos antes de comer</span></div></div><div class="stp"><span class="n">2</span><div><b>A fibra vira gel</b><span class="t">O estômago esvazia mais devagar e a saciedade dura mais</span></div></div><div class="stp"><span class="n">3</span><div><b>A tarde chega diferente</b><span class="t">Com menos fome, fica mais fácil passar pelo doce e seguir</span></div></div></div>` +
    (CONFIG.mostrarEstudo ? `<div class="card study"><b class="num">62 estudos, 3.877 pessoas</b><p>Uma revisão sobre fibras viscosas encontrou redução modesta de peso e de cintura, mesmo sem dieta de calorias contadas.</p><small>Jovanovski e colaboradores, <a href="https://pubmed.ncbi.nlm.nih.gov/31897475/" target="_blank" rel="noopener">American Journal of Clinical Nutrition, 2020</a>. A revisão avaliou fibras, e este programa não foi testado nela.</small></div>` : ''), 'Quero ver a minha versão'),
  /* 13 */ () => number('Qual é o seu peso hoje?', 'weight', 'kg', 35, 250),
  /* 14 */ () => number('Qual é a sua altura?', 'height', 'cm', 130, 210, { parse: v => v > 0 && v < 3 ? v * 100 : v, base: () => 160 }),
  /* 15 */ () => {
    const min = pesoMinimo();
    if (S.target != null && (S.target > S.weight || S.target < min)) S.target = null;
    return number('E qual peso faria você se sentir bem?', 'target', 'kg', 35, 250, {
      base: () => S.weight,
      check: v => {
        if (v > S.weight) return { ok: false, t: 'A meta precisa ser igual ou menor que o seu peso de hoje' };
        if (v < min) return { ok: false, t: `Para a sua altura, o menor peso na faixa adequada é ${kg(min)}` };
        const d = r1(S.weight - v);
        return { ok: true, t: d ? `${kg(d)} a menos que hoje` : 'Manter o peso e cuidar da leveza' };
      },
    });
  },
  /* 16 */ () => single('Como é a sua rotina?', [
    { v: 'fora', ic: '🏢', t: 'Trabalho fora o dia todo' }, { v: 'casa', ic: '💻', t: 'Trabalho em casa' }, { v: 'familia', ic: '🏠', t: 'Cuido da casa e da família' }, { v: 'corrida', ic: '🏃‍♀️', t: 'Cada dia é de um jeito' },
  ], 'routine', 'Para encaixar o copo no momento certo'),
  /* 17 */ () => single('Quantas horas você dorme por noite?', [
    { v: '<5', ic: '😵', t: 'Menos de 5 horas' }, { v: '5-6', ic: '🌙', t: '5 a 6 horas' }, { v: '7-8', ic: '😊', t: '7 a 8 horas' }, { v: '>8', ic: '💤', t: 'Mais de 8 horas' },
  ], 'sleep'),
  /* 18 */ () => {
    const d = r1(S.weight - S.target);
    if (!d) return info('🌿', comNome('seu foco é leveza.'), '<p>Você quer manter o peso e se sentir melhor no próprio corpo. Seu plano vai cuidar de saciedade, barriga mais leve e constância.</p>', 'Ver o próximo passo');
    const m = Math.min(d, Math.max(1, Math.round(S.weight * 0.05 * 2) / 2));
    const quando = q => { const x = new Date(); x.setDate(x.getDate() + Math.ceil(q / CONFIG.ritmoKgSemana) * 7); return `${MESES[x.getMonth()]} de ${x.getFullYear()}`; };
    return {
      html: title(comNome(`sua primeira marca está a <span class="hl">${kg(m)}</span> daqui`), 'Metas menores são mais fáceis de manter') +
        `<div class="card mark"><div class="first"><span>Primeira marca</span><b>${kg(r1(S.weight - m))}</b></div><div><span>Referência de tempo</span><b>${quando(m)}</b></div>${d > m ? `<div><span>Sua meta completa</span><b>${kg(S.target)}</b></div><div><span>Referência de tempo</span><b>${quando(d)}</b></div>` : ''}</div>
        <p class="note">Conta de referência com ${num(CONFIG.ritmoKgSemana)} kg por semana. Não é previsão nem promessa: o resultado depende da alimentação, do sono, do movimento e da sua saúde.</p>` + foot('Quero dar o primeiro passo'),
      mount() { bindGo(); },
    };
  },
  /* 19 */ () => single('Você reserva 2 minutos por dia, por 21 dias, para testar?', [
    { v: 'sim', ic: '💪', t: 'Reservo, pode montar' }, { v: 'hoje', ic: '🤩', t: 'Reservo e quero começar logo' }, { v: 'duvida', ic: '🤔', t: 'Reservo, mas tenho dúvidas' },
  ], 'commit'),
  /* 20 */ () => single('Última pergunta: o que você quer sentir primeiro?', GOALS, 'priority', 'É esta resposta que mais pesa na sua versão'),
  /* 21 */ () => ({
    loader: true,
    html: `<div class="load">${title(comNome('montando o seu resultado'))}<div class="ring"><svg viewBox="0 0 120 120" width="120" height="120" aria-hidden="true"><circle cx="60" cy="60" r="52" fill="none" stroke="#EEDFCF" stroke-width="10"/><circle id="rc" cx="60" cy="60" r="52" fill="none" stroke="#B4430F" stroke-width="10" stroke-linecap="round" stroke-dasharray="326.7" stroke-dashoffset="326.7"/></svg><b id="pc">0%</b></div><div class="load-list">${['Lendo o IMC para a sua idade', 'Comparando as suas respostas', 'Escolhendo entre as 3 versões'].map(t => `<div><i aria-hidden="true">○</i>${t}</div>`).join('')}</div></div>`,
    mount() {
      const t0 = performance.now(), me = idx, rows = app.querySelectorAll('.load-list div');
      const tick = now => {
        if (idx !== me || exitReason) return;
        const p = Math.min(1, (now - t0) / 2800);
        $('rc').style.strokeDashoffset = 326.7 * (1 - p); $('pc').textContent = Math.round(p * 100) + '%';
        rows.forEach((r, i) => { if (p >= (i + 1) / rows.length - 0.01) { r.classList.add('done'); r.querySelector('i').textContent = '✓'; } });
        if (p < 1) raf = requestAnimationFrame(tick); else next(true);
      };
      raf = requestAnimationFrame(tick);
    },
  }),
  /* 22 */ () => {
    const b = imc(), id = senior(), f = faixaIMC(b, id), e = id ? ESCALA.idosa : ESCALA.adulta, v = versao(), n = e.lb.length, sig = [];
    if (S.bloat === 'diario') sig.push('Barriga estufada quase todo dia');
    if (S.bloat === 'noite') sig.push('Barriga estufada à noite ou depois de comer');
    if (S.barriers.includes('fome')) sig.push('Fome e vontade de doce no fim da tarde');
    if (S.tries === 'sanfona') sig.push('Peso que vai e volta');
    if (S.tries === 'desisto') sig.push('Dificuldade de passar da segunda semana');
    if (S.tries === 'tudo') sig.push('Muitas tentativas e pouco que ficou');
    if (['<5', '5-6'].includes(S.sleep)) sig.push('Menos de 7 horas de sono, o que pode aumentar a fome');
    if (S.areas.some(a => ['barriga', 'cintura', 'todo'].includes(a))) sig.push(over40() ? 'Mudança na região da barriga, comum na transição da menopausa' : 'Incômodo com a região da barriga');
    return {
      html: title(comNome('seu resultado está pronto')) +
        `<div class="card version"><img src="assets/${v.img}" width="430" height="600" alt="${v.n}"><div class="in"><small>A sua versão é o</small><h4>${v.n}</h4><p>${v.d}</p></div></div>
        ${S.pain || S.routine ? `<h3>Por que esta versão combina com você</h3><div class="card"><p>${ESPELHO[S.pain] || ''} ${ENCAIXE[S.routine] || ''}</p></div>` : ''}
        ${sig.length ? `<h3>O que as suas respostas mostram</h3><ul class="card sig">${sig.slice(0, 5).map(x => `<li>${x}</li>`).join('')}</ul>` : ''}
        <h3>O seu IMC</h3><div class="card bmi"><div class="lb">${num(S.weight)} kg e ${num(S.height / 100, 3)} m</div><div class="v">${b.toLocaleString('pt-BR', { minimumFractionDigits: 1 })}</div><div class="cat">${f.n}</div>
          <div class="gauge" style="grid-template-columns:repeat(${n},1fr)">${e.cor.map(c => `<span style="background:${c}"></span>`).join('')}<i style="left:${posGauge(b, id).toFixed(1)}%"></i></div><div class="gauge-lb" style="grid-template-columns:repeat(${n},1fr)">${e.lb.map((l, i) => `<span class="${i === f.i ? 'on' : ''}">${l}</span>`).join('')}</div>
          <p class="note">Faixas ${id ? 'do SISVAN, do Ministério da Saúde, para 60 anos ou mais' : 'da OMS para adultos'}. O IMC é uma triagem e não mede gordura nem saúde sozinho.${b >= 40 ? ' Nesta faixa, o acompanhamento médico é importante.' : ''}</p></div>
        ${S.goals.length ? `<h3>O que o seu plano vai priorizar</h3><ul class="card plain yes">${GOALS.filter(g => S.goals.includes(g.v) || g.v === S.priority).map(g => `<li>${FOCO[g.v]}</li>`).join('')}</ul>` : ''}` + foot('Ver o meu plano de 21 dias'),
      mount() { bindGo(); },
    };
  },
  /* 23 */ () => CONFIG.depoimentos.length
    ? { html: title('Quem já fez o ritual') + `<div class="kit">${CONFIG.depoimentos.map(depo).join('')}</div><p class="note">Relatos reais publicados com autorização. Resultados variam.</p>` + foot('Quero ver o plano'), mount() { bindGo(); } }
    : info('', 'Imagine uma terça-feira com o copo', `<div class="card steps"><div class="stp"><span class="n">11h50</span><div><b>Você bate o copo</b><span class="t">Dois minutos, enquanto o almoço termina</span></div></div><div class="stp"><span class="n">12h10</span><div><b>Você monta o prato</b><span class="t">Metade verdura, e come na ordem certa, com a fome já mais calma</span></div></div><div class="stp"><span class="n">16h</span><div><b>A hora do doce chega</b><span class="t">O lanche já está planejado, e você consegue escolher</span></div></div><div class="stp"><span class="n">22h</span><div><b>Você marca o dia no plano</b><span class="t">Mais um feito, e nenhum recomeço marcado para segunda</span></div></div></div><p class="note">Cena ilustrativa. Cada pessoa responde de um jeito.</p>`, 'Quero essa terça-feira'),
  /* 24 */ () => oferta(),
];

function oferta() {
  const v = versao(), p = brl(CONFIG.preco), dia = brl(Math.ceil(CONFIG.preco / 21 * 10) / 10);
  const ordem = (S.commit === 'duvida' ? ['gastei'] : []).concat(S.barriers);
  let objs = [...new Set(ordem)]; if (objs.length < 2) objs = [...new Set(objs.concat(['gastei', 'tempo']))];
  const it = (img, t, d, b) => `<div class="card it"><img src="assets/${img}" width="84" height="84" alt="" loading="lazy"><div>${b ? '<em>Bônus incluso</em>' : ''}<b>${t}</b><span>${d}</span></div></div>`;
  const btn = (t) => `<button type="button" class="cta checkout">${t}</button>`;
  const suporte = CONFIG.emailSuporte ? ` ou pelo e-mail ${esc(CONFIG.emailSuporte)}` : '';
  return {
    offer: true,
    html: `<div class="offer">${title(comNome(`o ${v.n} já é seu resultado. Agora ele precisa de um plano.`))}
      <p class="sub">O Ritual do Copo Leve mostra o que bater, quando tomar, como montar o prato e o que fazer em cada um dos 21 dias, sem passar fome e sem contar calorias.</p>
      <img class="offer-img" src="assets/kit.jpg" width="900" height="506" alt="Ritual do Copo Leve em guia digital, no celular, ao lado de um copo com a mistura">
      <div class="price"><div class="l">Pagamento único</div><div class="now">${p}</div><div class="d">Menos de ${dia} por dia de plano${CONFIG.parcelas ? `<br>${esc(CONFIG.parcelas)}` : ''}</div></div>
      ${btn(`Quero o meu plano por ${p}`)}<p class="secure">Pagamento processado pela Kiwify · ${CONFIG.garantiaDias} dias de garantia</p>
      <h3>O caminho dos seus 21 dias</h3><div class="card steps"><div class="stp"><span class="n">1 a 7</span><div><b>Desinchar e cortar os beliscos</b><span class="t">Meia dose nos primeiros dias, água e o prato montado do jeito certo. A barriga costuma ficar mais leve</span></div></div><div class="stp"><span class="n">8 a 14</span><div><b>Fome sob controle</b><span class="t">O ${v.n} completo, lanche planejado e doce com estratégia</span></div></div><div class="stp"><span class="n">15 a 21</span><div><b>Hábito instalado</b><span class="t">Fome ou vontade, festa sem culpa e o plano para depois dos 21 dias</span></div></div></div>
      <h3>Tudo o que você recebe</h3><div class="kit">${it(v.img, 'A Receita: as 3 versões', `Com o ${v.n} em destaque, a rampa de adaptação e os cuidados`)}${it('kit.jpg', 'Rotina de 21 dias', 'Uma missão por dia, cardápio-modelo, a dose do copo e o check do dia')}${it('mercado.jpg', 'Lista de compras', 'A mistura e o mercado de cada semana, com preço médio')}${it('copos.jpg', 'Guia Barriga Leve', '12 ajustes que somam com o copo, e a rotina diz quando usar cada um', 1)}${it('sobremesas.jpg', '40 sobremesas sem açúcar refinado', 'Doces para os dias de vontade', 1)}${it('shakes.jpg', '20 shakes saciantes', 'Cafés da manhã e lanches de 2 minutos que seguram a fome', 1)}</div>
      <h3>Você nos contou. Veja como o plano responde</h3><div class="card">${objs.slice(0, 4).map(k => `<div class="ob"><b>${OBJ[k][0]}</b><span>${OBJ[k][1]}</span></div>`).join('')}</div>
      <div class="card gar"><div class="seal"><span><b>${CONFIG.garantiaDias}</b>DIAS</span></div><div><h4>${CONFIG.garantiaDias >= 21 ? 'Teste o plano inteiro. O risco é nosso.' : 'Comece hoje. Se não gostar, o dinheiro volta.'}</h4><p>${CONFIG.garantiaDias >= 21 ? 'Faça os 21 dias e ainda sobra tempo para decidir. ' : 'Faça a primeira semana inteira, com a rampa de adaptação. '}Se não gostar, peça o reembolso em até ${CONFIG.garantiaDias} dias pela Kiwify${suporte} e receba 100% do valor.</p></div></div>
      <h3>Para quem é</h3><ul class="card plain yes"><li>Quem belisca à tarde e quer chegar ao jantar com menos fome</li><li>Quem quer mudar um hábito pequeno por dia, sem contar calorias</li><li>Quem tem 2 minutos e um liquidificador ou uma garrafa com tampa</li></ul>
      <h3>Para quem não é</h3><ul class="card plain no"><li>Quem busca perda de peso rápida</li><li>Gestantes, lactantes e quem tem diabetes ou restrição médica a fibras</li><li>Quem quer substituir um tratamento ou remédio</li></ul>
      <div class="close"><h2>Amanhã, às 4 da tarde, a vontade de doce volta.</h2><p>A diferença está em ter o copo pronto antes dela.</p>${btn(`Começar o meu ritual por ${p}`)}<p class="secure">${CONFIG.garantiaDias} dias de garantia · Acesso por e-mail após a confirmação do pagamento</p></div>
      <h3>Perguntas frequentes</h3><div class="faq">
        <details><summary>Eu vou emagrecer com o copo?</summary><p>O copo ajuda na saciedade, e isso pode facilitar comer menos. A perda de peso depende do conjunto: alimentação, sono, movimento e saúde. Por isso não prometemos número de quilos.</p></details>
        <details><summary>Fibra não dá gases?</summary><p>Um pouco, nos primeiros dias. Por isso todas as versões começam com meia dose nos dias 1 a 3, e a rotina inclui água ao longo do dia. Costuma passar em 3 a 7 dias. Dor forte, barriga dura ou intestino travado não são normais: pare e procure atendimento.</p></details>
        <details><summary>Preciso comprar ingrediente caro?</summary><p>Não. A base é psyllium, uma fibra vendida em mercados e lojas a granel. Cada copo sai por ${CONFIG.custoCopo}, e mesmo nas versões de 2 copos fica abaixo de R$ 3 por dia (preço médio de referência).</p></details>
        <details><summary>Posso fazer tomando remédio?</summary><p>Mostre a receita ao seu médico antes de começar. A fibra pode diminuir a absorção de alguns remédios, então a regra é deixar 2 horas entre o copo e qualquer medicamento. Não pare nem mude nenhum remédio por conta própria.</p></details>
        <details><summary>E se eu tiver alergia a algum ingrediente?</summary><p>Confira a lista antes de preparar e não use o que faz mal a você.</p></details>
        <details><summary>Como recebo?</summary><p>O acesso chega no e-mail da compra depois da confirmação do pagamento. É tudo digital e abre no celular.</p></details>
        <details><summary>Como funciona a garantia?</summary><p>Você tem ${CONFIG.garantiaDias} dias a partir da compra para pedir o reembolso integral pela Kiwify${suporte}, sem precisar justificar.</p></details></div>
      <p class="legal">Material educativo sobre alimentação. Não é medicamento e não substitui médico ou nutricionista. Resultados variam de pessoa para pessoa. Imagens ilustrativas.<br>${[CONFIG.razaoSocial, CONFIG.cnpj && `CNPJ ${CONFIG.cnpj}`, CONFIG.endereco].filter(Boolean).map(esc).join(' · ')}${CONFIG.razaoSocial ? '<br>' : ''}<a href="privacidade.html">Privacidade</a> · <a href="termos.html">Termos</a></p>
      </div><div class="buybar" id="buybar">${btn(`Quero o meu plano por ${p}`)}</div>`,
    mount() {
      once('offer', () => track('ViewContent', { value: CONFIG.preco, currency: 'BRL' }));
      const all = [...app.querySelectorAll('.checkout')], bar = $('buybar'), inline = all.filter(b => !bar.contains(b));
      all.forEach(b => b.onclick = comprar);
      /* barra fixa de compra: aparece quando nenhum botão da página está na tela */
      const upd = () => {
        if (!document.body.contains(bar)) return removeEventListener('scroll', upd);
        const h = innerHeight, vis = inline.some(b => { const r = b.getBoundingClientRect(); return r.bottom > 0 && r.top < h; });
        bar.classList.toggle('on', !vis && scrollY > 250);
      };
      addEventListener('scroll', upd, { passive: true }); addEventListener('resize', upd); upd();
      obs = { disconnect() { removeEventListener('scroll', upd); removeEventListener('resize', upd); } };
    },
  };
}
function linkCheckout() {
  if (!/^https:\/\//.test(CONFIG.checkoutUrl)) return null;
  const u = new URL(CONFIG.checkoutUrl);
  Object.entries(store.get('rcl_utm') || {}).forEach(([k, v]) => u.searchParams.set(k, v));
  return u.toString();
}
function comprar() {
  const u = linkCheckout();
  if (!u) return toast('Checkout ainda não configurado (config.js)');
  track('InitiateCheckout', { value: CONFIG.preco, currency: 'BRL' });
  location.href = u;
}
function toast(t) { const x = $('toast'); x.textContent = t; x.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => x.classList.remove('on'), 2600); }

/* ============ NAVEGAÇÃO ============ */
const LAST = STEPS.length - 1;
function saida(r) {
  const x = SAIDAS[r];
  return { exit: true, html: `<div class="info"><div class="big" aria-hidden="true">${x.ic}</div>${title(x.t)}<p>${x.p}</p><p class="note">Marcou errado? Volte e ajuste a resposta.</p></div><div class="foot"><button type="button" class="cta" id="go">Voltar e revisar</button></div>`, mount() { $('go').onclick = () => history.back(); } };
}
/* ninguém chega ao resultado ou à oferta pulando perguntas ou a triagem */
function primeiraPendente(i) {
  const req = [[1, () => S.age], [2, () => S.areas.length], [4, () => S.name], [5, () => S.pain], [6, () => S.tries], [8, () => S.barriers.length], [10, () => S.goals.length], [11, () => S.bloat], [13, () => S.weight != null], [14, () => S.medidas && S.height != null], [15, () => S.target], [16, () => S.routine], [17, () => S.sleep], [19, () => S.commit], [20, () => S.priority]];
  for (const [n, ok] of req) if (n < i && !ok()) return n;
  return i;
}
function render() {
  cancelAnimationFrame(raf); if (obs) { obs.disconnect(); obs = null; }
  locked = true; /* trava curta: evita que um toque duplo acerte o botão da tela seguinte */
  clearTimeout(render.t); render.t = setTimeout(() => { locked = false; }, 280);
  if (!exitReason && idx > 1) {
    idx = primeiraPendente(idx);
    if (idx >= 15) exitReason = barreira();
  }
  const step = exitReason ? saida(exitReason) : STEPS[idx]();
  app.innerHTML = `<section class="screen">${step.html}</section>`;
  $('top').style.display = step.hero ? 'none' : '';
  $('back').style.visibility = step.loader ? 'hidden' : 'visible';
  const pct = Math.round(idx / LAST * 100), pb = $('bar').parentElement;
  pb.style.display = step.offer || step.exit ? 'none' : '';
  pb.setAttribute('aria-valuenow', pct); $('bar').style.width = pct + '%';
  step.mount();
  scrollTo(0, 0);
  if (idx || exitReason) { const h = app.querySelector('h1,h2'); if (h) h.focus({ preventScroll: true }); }
  if (!step.hero && !step.exit) once('s' + idx, () => track('QuizStep', { step: idx }, true));
}
function go(i, replace) {
  idx = i;
  history[replace ? 'replaceState' : 'pushState']({ i: idx, x: exitReason }, '');
  render();
}
function next(fromLoader) {
  locked = true;
  if (idx === 14) { S.medidas = true; save(); }
  const b = [1, 14].includes(idx) ? barreira() : null;
  if (b) { exitReason = b; return go(idx); }
  exitReason = null;
  go(Math.min(idx + 1, LAST), fromLoader === true);
}
$('back').onclick = () => history.back();
addEventListener('popstate', e => { const s = e.state || { i: 0 }; idx = s.i; exitReason = s.x || null; render(); });
addEventListener('pageshow', e => { if (e.persisted) locked = false; });

(() => {
  const s = history.state;
  if (s && Number.isInteger(s.i)) { idx = Math.max(0, Math.min(s.i, LAST)); exitReason = SAIDAS[s.x] ? s.x : null; }
  else history.replaceState({ i: 0, x: null }, '');
  if (STEPS[idx] && idx === 21) idx = 22;
  render();
})();

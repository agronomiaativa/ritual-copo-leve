/* Tudo o que você edita antes de publicar está neste arquivo. */
const CONFIG = {
  produto: 'Ritual do Copo Leve',
  checkoutUrl: 'https://pay.kiwify.com.br/pQ97kHU', // link da Kiwify. Vazio = o botão avisa que o checkout ainda não foi ligado
  preco: 29.90,                  // tem que ser igual ao da Kiwify
  parcelas: '',               // ex.: 'ou 6x de R$ 6,94'. Copie da Kiwify. Vazio = não aparece
  garantiaDias: 7,            // configure o mesmo prazo na Kiwify
  custoCopo: 'menos de R$ 1,50', // custo POR COPO (Lista de Compras: R$ 0,87 a R$ 1,44)
  metaPixelId: '',            // só números. Vazio = nenhum rastreamento carrega
  emailSuporte: '',           // aparece no FAQ e nas páginas legais
  razaoSocial: '', cnpj: '', endereco: '',
  mostrarEstudo: true,        // a receita usa psyllium (fibra viscosa), então o estudo se aplica
  ritmoKgSemana: 0.5,         // usado apenas na conta de referência da meta
  fotoProva: 'assets/prova-provisoria.jpg', // foto do topo da tela de prova (aparece como "Imagem ilustrativa"). Vazio = sem foto
  // Somente depoimentos reais, com autorização por escrito. Vazio = a tela mostra "Um dia com o copo".
  // { texto: '...', nome: 'Nome, 47 anos', foto: 'assets/cliente1.jpg' }
  depoimentos: [],
};

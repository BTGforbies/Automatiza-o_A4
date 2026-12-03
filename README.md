# A4 nas Redes

Aplicação para ler as duas edições semanais do **Câmara nas Redes pelo link**, revisar seus dados e gerar PDFs A4. A edição de segunda mantém o QR code criado automaticamente a partir do endereço informado.

Página pública: [A4 nas Redes](https://corip-direx.github.io/A4-nas-Redes/).

## Usar

1. Escolha **Segunda** (1ª edição) ou **Quinta** (2ª edição) e cole o link público correspondente de `cd.leg.br` ou do Looker Studio.
2. Escolha **Visualizar e salvar** para abrir o A4 ou **Salvar sem visualizar** para baixar o PDF diretamente.
3. Na prévia, clique nos textos e números para corrigir no próprio relatório. Na edição de segunda, os argumentos ausentes podem ser preenchidos com texto e percentual antes de salvar; o texto inicial e a metodologia são fixos.
4. Use **Aplicar correções no A4** ou **Salvar PDF automaticamente**. O download incorpora também as correções pendentes.

Cada relatório visualizado ou salvo entra no **Histórico de relatórios**. Use **Abrir e editar** para retomar a versão salva, corrigir o A4 e baixar outro PDF. **Excluir** remove o registro após confirmação. O banco guarda os dados e textos do relatório, além do link de origem; o PDF é gerado novamente no navegador quando solicitado.

O histórico é protegido por uma chave aleatória criada neste navegador. Em **Usar o histórico em outro dispositivo**, copie a chave e informe-a no outro navegador para acessar os mesmos registros. Guarde-a em privado: ela dá permissão para editar e excluir. Se perder a chave, os registros antigos não poderão ser recuperados. Relatórios anteriores à criação do histórico não aparecem automaticamente.

O painel **Ajustar dados e textos antes de gerar** oferece os mesmos campos em formulário. As duas formas de edição são sincronizadas. Na aba Segunda, **Gerar novamente Evolução e Panorama** substitui os dois textos por uma nova síntese dos dados atuais.

Na aba Quinta, a saída segue o modelo azul da 2ª edição: **Parcial da semana** e cinco propostas com postagens, engajamento, participação, **Canal de Destaque**, **O que mobilizou** e **O que dizem**. O relatório de referência ocupa três páginas A4, com uma proposta na primeira página e duas nas seguintes. Essa edição não apresenta gráficos nem QR code; o cabeçalho continua abrindo o link completo.

A entrada passou a ser o link: o sistema não solicita o PDF de origem nem uma imagem de QR code. O botão de teste com dados do modelo foi removido. Os dados de referência existentes no repositório são usados apenas pelos testes.

## Arquitetura

```text
Link informado → serviço de raspagem → painel público Câmara nas Redes
                         ↓
                 métricas e propostas
                         ↓
Navegador → novos textos → revisão no A4 → PDF
    └─────→ histórico no banco D1 ←────┘
    └────→ QR code do link informado ──────┘
```

O GitHub Pages hospeda a interface estática, a fonte e os recursos do relatório. O serviço em `services/scraper/` resolve o link, extrai a configuração do painel e consulta os indicadores com seus próprios filtros e períodos. O navegador recebe os dados estruturados necessários ao A4. Não são usadas credenciais Google.

O adaptador da **1ª edição** suporta o formato com as páginas Destaques e Analítico e cinco páginas de propostas no Looker Studio/Data Studio. O contexto de cada projeto vem do respectivo texto no Resumo Executivo da primeira página. As páginas de propostas fornecem títulos, descrições, três argumentos, amostra analisada, engajamento, postagens, autores e alcance. A variação usa a comparação da semana anterior disponibilizada no painel; os percentuais usam o total de engajamento extraído.

O adaptador da **2ª edição** lê os cinco blocos editoriais da página Destaques e o período configurado no painel. Ele preserva a ordem das propostas, extrai os três textos de análise de cada uma e aceita tanto títulos de projetos quanto títulos temáticos com propostas relacionadas. O navegador usa um modelo e um renderizador próprios para essa edição, sem passar pela síntese ou pelos gráficos de segunda.

São aceitos links HTTPS de `cd.leg.br`, `camara.leg.br`, `www.camara.leg.br`, `lookerstudio.google.com` e `datastudio.google.com`. Os redirecionamentos são validados e somente os endpoints públicos do painel são consultados. Links privados, dados incompletos, layouts diferentes e falhas de rede são informados sem substituição por dados demonstrativos. Mudanças no formato do Looker Studio podem exigir atualização do adaptador.

Na edição de segunda, o QR é gerado localmente em PNG, com correção de erros média e margem branca de quatro módulos. Ele codifica o link informado e dispensa imagens ou serviços externos de QR. Todo o cabeçalho de cada página A4 é clicável e abre esse endereço na web, inclusive no PDF exportado. A área branca do cabeçalho de segunda é aproveitada para ampliar o QR sem remover a margem necessária à leitura.

## Executar localmente

Requer **Node.js 22.14 ou superior**. Não há pacotes npm adicionais para instalar.

```sh
npm start
```

Abra `http://localhost:8000`. O comando serve a interface e a API juntas. `PORT` permite trocar a porta. Em redes corporativas com proxy, versões recentes do Node aceitam `NODE_USE_ENV_PROXY=1`.

Um servidor apenas estático, como `python -m http.server`, não executa a raspagem. Para testar a funcionalidade completa, use o comando acima. Não abra a interface por `file://`.

## Publicação e API

O GitHub Pages usa `main`, pasta raiz, com `.nojekyll` e caminhos relativos. `SOURCE_CONFIG.endpoint`, em `assets/js/source-config.js`, aponta para o serviço de leitura. Em `localhost`/`127.0.0.1`, a interface usa `/api/scrape` na mesma origem.

O serviço exporta um Worker ES Module independente da interface. O projeto de hospedagem está identificado em `services/scraper/.openai/hosting.json`. `npm run build:scraper` gera `services/scraper/dist/server/index.js` e o manifesto. Credenciais de hospedagem não pertencem ao código público.

`POST /api/scrape` recebe JSON `{ "url": "https://cd.leg.br/…" }` e responde `{ "report": { ... }, "source": { "url", "resolvedUrl", "title", "fetchedAt", "adapter" } }`. Erros usam `{ "error": "mensagem" }` com status HTTP correspondente. `GET /health` retorna o estado do serviço.

O CORS permite a origem do GitHub Pages do projeto e origens locais. `ALLOWED_ORIGINS` pode definir outra lista separada por vírgula. Leituras simultâneas do mesmo link são agrupadas; há limites de tamanho, tempo, concorrência e frequência por instância. O histórico usa Cloudflare D1 com chave de acesso individual enviada em `X-A4-History-Key`. O banco armazena apenas o hash dessa chave e separa as consultas e alterações por ela. A versão local usa SQLite em `services/scraper/.sites-runtime/history.sqlite`.

`GET /api/history` lista os relatórios da chave. `POST /api/history` cria um registro com `{ "url", "report" }`. `GET`, `PUT` e `DELETE /api/history/:id` abrem, atualizam e excluem um registro, respectivamente. O tamanho do JSON é limitado a 120 KB.

## Saída e edição

Evolução e Panorama são produzidos novamente com as métricas, os resumos executivos de cada proposta e os argumentos. Os textos prontos de Evolução e Panorama da fonte não são copiados.

Como ainda não há um serviço de IA configurado, o site usa **síntese local por regras**, identificada na interface. Os prompts ficam em `assets/js/narrative-prompts.js`. A síntese ordena as propostas pelo engajamento e usa fatos presentes nos contextos; não inventa mediana anual nem posição no ranking do ano.

Os tetos são **300 caracteres para Evolução** e **900 para Panorama**, contando espaços. As áreas têm alturas fixas de **76 pt** e **149 pt**. Além dos caracteres, o navegador verifica o encaixe real com a fonte: o texto termina antes do fim da linha vertical e não continua em outra página. A interface mostra contadores e informa ajustes. Textos manuais longos são reduzidos em limite de palavra com reticências; a síntese local busca frases completas que preservem as cinco propostas.

Os contextos das propostas podem continuar em outras páginas. O texto inicial e a metodologia são fixos. Os argumentos mantêm barras horizontais e uma escala comum. A seta fica verde para alta, vermelha para queda e cinza para estabilidade.

Revisões manuais de Evolução e Panorama são preservadas ao reorganizar ou salvar. Alterar métricas recalcula os textos ainda não revisados. Para substituir também uma revisão manual, use **Gerar novamente Evolução e Panorama**.

O download captura as páginas em alta resolução e preserva os links dos QR codes. **Imprimir / Salvar PDF** permite exportar com texto selecionável: A4, escala 100%, margens nenhuma e gráficos de fundo habilitados.

### IA opcional

`GENERATION_CONFIG.endpoint` pode apontar para um serviço HTTPS que receba `{ prompts, data }` por POST e responda `{ "evolution": "...", "panorama": "..." }`. Os dados excluem os parágrafos prontos da fonte. Chaves do provedor ficam no servidor. Falhas de um endpoint configurado são informadas ao usuário.

## Estrutura

```text
index.html                       Interface de importação por link e revisão
assets/js/app.js                 Importação, editor e prévia
assets/js/report-history.js      Cliente do histórico e chave do navegador
assets/js/report-source.js       Cliente da API e validação da resposta
assets/js/source-config.js       Endereço do serviço de leitura
assets/js/qr-code.js             Geração local do QR code
assets/js/report-model.js        Preparação dos dados
assets/js/report-content.js      Texto inicial e metodologia fixos
assets/js/report-narratives.js   Síntese de Evolução e Panorama
assets/js/narrative-prompts.js   Prompts e endpoint opcional de IA
assets/js/report-renderer.js     Montagem e paginação do A4
assets/js/thursday-model.js      Dados da edição de quinta
assets/js/thursday-renderer.js   Montagem do A4 azul de quinta
assets/js/report-editing.js      Edição no relatório
assets/js/cover-text.js          Limites e encaixe dos destaques
assets/js/pdf-download.js        Download do PDF
assets/css/                     Interface, layout A4 e impressão
assets/templates/               Cabeçalho e rodapé aprovados
assets/fonts/                   Inter e licença OFL
assets/vendor/                  Bibliotecas locais e licenças
services/scraper/src/            Adaptador Looker Studio, API e histórico
services/scraper/drizzle/        Migração do banco D1
services/scraper/scripts/        Servidor local e build
tests/                          Testes de dados, interface e layout
tests/fixtures/                 Respostas públicas de referência
```

## Verificação

`npm test` verifica extração, filtros, datas, métricas, origem dos dados, falhas sem dados de modelo, QR, novos textos e limites.

Para o layout real no Chrome, instale `playwright`, `pymupdf` e `pillow` e execute `python tests/check-layout.py`. Esse teste usa uma API simulada dentro do próprio teste e verifica textos extensos, edição no A4 e os dois downloads. Não há modo demonstrativo na aplicação.

Para um painel real, inicie `npm start`, instale também `zxing-cpp` e execute `python tests/check-live-link.py`. Configure `A4_BASE_URL=http://localhost:8000` ou a URL publicada; `A4_REPORT_URL` seleciona outro painel público. O teste lê o painel sem simulação, decodifica o QR e exporta o PDF. `CHROME_PATH` permite selecionar outro Chrome/Chromium. Os artefatos ficam em `output/pdf/`, ignorada pelo Git.

O cabeçalho foi renderizado a partir do SVG aprovado. Para reconstruí-lo, use `python scripts/render-header.py`. A edição é sobreposta com fundo transparente e o QR ocupa o espaço branco reservado.

# A4 nas Redes

Aplicação web para revisar os dados de um relatório e gerar sua saída A4 no modelo Câmara nas Redes. O processamento dos arquivos acontece no navegador.

Página pública: [A4 nas Redes](https://btgforbies.github.io/Automatiza-o_A4/).

A publicação no GitHub Pages usa a branch `main`, pasta raiz. Os caminhos dos arquivos são relativos para funcionar também no endereço do projeto. O arquivo `.nojekyll` mantém os arquivos estáticos sem processamento pelo Jekyll.

## Executar

Sirva a pasta do projeto por HTTP e abra `index.html` no navegador. Por exemplo, com Python 3 instalado:

```sh
python -m http.server 8000
```

Acesse `http://localhost:8000`. Os módulos JavaScript precisam de um servidor local; abrir o arquivo diretamente com `file://` pode bloqueá-los. A leitura do PDF usa PDF.js por CDN. A prévia, a fonte e a arte do relatório são locais.

## Conferir a saída

1. Envie o PDF de origem, seu QR code e o link, ou clique em **Testar com dados do modelo**.
2. Escolha **Visualizar e salvar** para abrir o A4 ou **Salvar sem visualizar** para iniciar o download diretamente.
3. Na prévia, clique nos textos, títulos, números e argumentos para corrigir no próprio relatório. O texto inicial e a metodologia ficam fixos.
4. Use **Aplicar correções no A4** para reorganizar as páginas. Ao clicar em **Salvar PDF automaticamente**, as correções pendentes também são aplicadas antes do download.

O painel **Ajustar dados e textos antes de gerar** oferece os mesmos campos em um formulário. As correções no A4 são sincronizadas com esses campos. O botão **Gerar novamente Evolução e Panorama** refaz os dois textos a partir dos dados atuais; use-o quando quiser substituir uma revisão manual.

A opção **Imprimir / Salvar PDF** acima da prévia também permite usar a impressão do navegador. Nesse caso, selecione **Salvar como PDF**, A4, escala 100%, margens nenhuma e gráficos de fundo habilitados.

O texto inicial e a metodologia ficam fixos. Evolução e Panorama têm áreas fixas na página de destaques: seus textos terminam antes do final da linha vertical e não continuam em outra página. Os contextos das propostas podem crescer e continuar nas páginas seguintes. Os dados do modelo formam quatro páginas; contextos maiores podem gerar mais páginas. O download automático usa imagens de alta resolução da prévia, com os links dos QR codes preservados. A opção de impressão mantém o texto selecionável.

Os argumentos mantêm barras horizontais e percentuais. Todos os gráficos do relatório compartilham a mesma escala. O QR code ocupa o retângulo branco no cabeçalho e aponta para o link informado. O exemplo inclui o QR code e o link do documento de referência; ao enviar seus arquivos, eles são substituídos pelos seus dados.

## Evolução e Panorama

Os dois textos da página de destaques são produzidos novamente com os dados, contextos e argumentos das propostas. Os parágrafos de Evolução e Panorama do PDF original não são usados como entrada. Os prompts editoriais definidos a partir dos exemplos ficam em `assets/js/narrative-prompts.js`.

Os tetos são **300 caracteres para Evolução** e **900 para Panorama**, contando espaços. A área útil tem altura fixa de **76 pt** e **149 pt**, respectivamente. O navegador verifica o encaixe real com a fonte do relatório: letras largas, caixa alta e quebras de linha podem exigir textos menores que o teto de caracteres. O excedente é reduzido antes de gerar a prévia, imprimir ou baixar; a edição no A4 aplica a mesma verificação. A interface mostra contadores e informa quando um texto precisou ser ajustado. Os limites estão centralizados em `assets/js/cover-text.js` e são incluídos nos prompts de geração.

Na síntese local, o sistema tenta uma versão mais concisa com frases completas e prioriza manter as propostas antes de reduzir os detalhes. Uma correção manual não é substituída por um texto novo: se ela ultrapassar os limites, o excedente é retirado em um limite de palavra e indicado por reticências.

Como não há um serviço de IA configurado, o site usa **síntese local por regras**, identificada na interface. Ela ordena as propostas pelo engajamento, reúne os argumentos mais recorrentes e usa fatos de tramitação identificados nos contextos. Esse modo funciona no GitHub Pages e não chama um modelo de IA.

Evolução considera alta, queda ou estabilidade. A seta fica verde para alta, vermelha para queda e cinza para estabilidade. A mediana anual só é citada quando preenchida no campo opcional; a posição do período entre os maiores do ano não é inferida sem uma série histórica.

As revisões manuais de Evolução e Panorama são preservadas ao reorganizar ou salvar as páginas. Ao alterar métricas ou propostas, os textos ainda não revisados são recalculados. Para substituir também uma revisão manual, use **Gerar novamente Evolução e Panorama**.

### Integração futura com IA

`GENERATION_CONFIG.endpoint`, em `assets/js/narrative-prompts.js`, pode apontar para um serviço HTTPS que receba um POST JSON com `{ prompts, data }` e responda `{ "evolution": "...", "panorama": "..." }`. `data` contém apenas as métricas necessárias e as propostas, sem os parágrafos originais da página de destaques, o arquivo PDF ou a imagem do QR code. O serviço deve aceitar requisições da origem do site e manter as chaves do provedor no servidor.

O GitHub Pages hospeda os arquivos estáticos; o serviço de IA precisa ser configurado separadamente. Quando esse endpoint estiver definido, falhas de geração são informadas ao usuário e não são substituídas silenciosamente pela síntese local.

## Estrutura

```text
index.html                  Interface e dependências externas
assets/css/style.css        Estilos da página
assets/css/report.css       Layout A4 e impressão
assets/js/app.js            Envio, editor e prévia
assets/js/pdf-reader.js     Leitura do PDF e da imagem do QR code
assets/js/report-parser.js  Extração de métricas e propostas
assets/js/report-content.js Texto inicial e metodologia fixos
assets/js/report-model.js   Preparação dos dados de saída
assets/js/report-narratives.js Síntese de Evolução e Panorama
assets/js/narrative-prompts.js Prompts e endpoint opcional
assets/js/report-growth.js  Variações positivas, negativas e estáveis
assets/js/report-renderer.js Montagem e paginação pelo tamanho real dos textos
assets/js/report-editing.js Edição diretamente no relatório A4
assets/js/cover-text.js     Limites de caracteres e encaixe na página de destaques
assets/js/pdf-download.js   Download direto das páginas A4
assets/js/utils.js          Formatação e limpeza de texto
assets/templates/           Cabeçalho e rodapé do modelo aprovado
assets/fonts/               Fonte Inter e licença OFL
assets/data/                Dados demonstrativos do modelo
assets/vendor/              Bibliotecas locais de exportação e licenças
tests/                     Verificações de extração e layout
```

## Entrada esperada

O extrator foi preparado para o formato do relatório Câmara nas Redes usado no projeto: capa, página de análise e cinco páginas de propostas. O PDF deve ter texto selecionável. Relatórios digitalizados como imagem precisam passar por OCR antes do uso. A imagem do QR code deve ser PNG ou JPEG e apontar para o link informado.

Confira os números exibidos abaixo do formulário após gerar o arquivo, pois a extração depende da diagramação do relatório de origem.

## Testes

Com Node.js instalado, execute `npm test` para verificar a extração e a preparação dos dados.

Para verificar o layout real no Chrome, instale `playwright`, `pymupdf` e `pillow` e execute `python tests/check-layout.py`. A variável `CHROME_PATH` permite informar outro executável do Chrome/Chromium. O teste verifica quatro páginas com os dados de referência, continuação de textos longos, conteúdo preservado, cabeçalho, QR code, gráficos, seta negativa, edição no A4, revisões preservadas, upload de um PDF de teste e os dois caminhos de download. As provas são gravadas em `output/pdf/`.

O cabeçalho de impressão foi renderizado em alta resolução a partir do SVG aprovado para preservar seus filtros e transparências na exportação. O SVG original recortado e o rodapé vetorial permanecem em `assets/templates/`.

O número da edição é sobreposto como texto transparente, sem uma faixa sobre a imagem do Congresso. Para renderizar novamente o SVG, execute `python scripts/render-header.py`. O QR code demonstrativo é gerado a partir do link original com bordas brancas; sua preparação requer `qrcode`.

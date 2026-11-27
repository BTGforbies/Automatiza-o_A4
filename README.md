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

1. Clique em **Testar com dados do modelo** para usar os textos e números da referência, ou envie o PDF de origem, seu QR code e o link.
2. Revise os títulos, textos, métricas e os três argumentos de cada proposta.
3. Clique em **Atualizar prévia A4**.
4. Ao final da prévia, clique em **Salvar PDF automaticamente** para baixar o arquivo A4. O botão mostra o progresso e fica indisponível enquanto o arquivo é preparado.

A opção **Salvar PDF** acima da prévia também permite usar a impressão do navegador. Nesse caso, selecione **Salvar como PDF**, A4, escala 100%, margens nenhuma e gráficos de fundo habilitados.

O texto inicial e a metodologia ficam fixos. Os demais textos quebram linhas e os blocos crescem conforme o conteúdo. Quando falta espaço, o conteúdo continua em outra página sem ser cortado. Os dados do modelo formam quatro páginas; textos maiores podem gerar mais páginas. O download automático usa imagens de alta resolução da prévia, com os links dos QR codes preservados. A opção de impressão mantém o texto selecionável.

Os argumentos mantêm barras horizontais e percentuais. Todos os gráficos do relatório compartilham a mesma escala. O QR code ocupa o retângulo branco no cabeçalho e aponta para o link informado. O exemplo inclui o QR code e o link do documento de referência; ao enviar seus arquivos, eles são substituídos pelos seus dados.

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
assets/js/report-renderer.js Montagem e paginação pelo tamanho real dos textos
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

Para verificar o layout real no Chrome, instale `playwright`, `pymupdf` e `pillow` e execute `python tests/check-layout.py`. A variável `CHROME_PATH` permite informar outro executável do Chrome/Chromium. O teste verifica quatro páginas com os dados de referência, continuação de textos longos, conteúdo preservado, cabeçalho, QR code, gráficos, edição e download real sem janela de impressão. As provas são gravadas em `output/pdf/`.

O cabeçalho de impressão foi renderizado em alta resolução a partir do SVG aprovado para preservar seus filtros e transparências na exportação. O SVG original recortado e o rodapé vetorial permanecem em `assets/templates/`.

O número da edição é sobreposto como texto transparente, sem uma faixa sobre a imagem do Congresso. Para renderizar novamente o SVG, execute `python scripts/render-header.py`. O QR code demonstrativo é gerado a partir do link original com bordas brancas; sua preparação requer `qrcode`.

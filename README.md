# Gerador de resumo A4 — Câmara nas Redes

Aplicação web que lê um relatório PDF com texto selecionável e gera um resumo executivo em PDF A4. O usuário informa também uma imagem de QR code e o link da versão completa. O processamento dos arquivos acontece no navegador.

## Executar

Sirva a pasta do projeto por HTTP e abra `index.html` no navegador. Por exemplo, com Python 3 instalado:

```sh
python -m http.server 8000
```

Acesse `http://localhost:8000`. Os módulos JavaScript precisam de um servidor local; abrir o arquivo diretamente com `file://` pode bloqueá-los. É necessária uma conexão com a internet para carregar PDF.js e pdfmake dos CDNs.

## Estrutura

```text
index.html                  Interface e dependências externas
assets/css/style.css        Estilos da página
assets/js/app.js            Formulário, validação e mensagens
assets/js/pdf-reader.js     Leitura do PDF e da imagem do QR code
assets/js/report-parser.js  Extração de métricas e propostas
assets/js/pdf-template.js   Layout do resumo A4
assets/js/utils.js          Formatação e limpeza de texto
```

## Entrada esperada

O extrator foi preparado para o formato do relatório Câmara nas Redes usado no projeto: capa, página de análise e cinco páginas de propostas. O PDF deve ter texto selecionável. Relatórios digitalizados como imagem precisam passar por OCR antes do uso. A imagem do QR code deve ser PNG ou JPEG e apontar para o link informado.

Confira os números exibidos abaixo do formulário após gerar o arquivo, pois a extração depende da diagramação do relatório de origem.

## Testes

Com Node.js instalado, execute `npm test` para verificar a extração das métricas e a validação das páginas necessárias.

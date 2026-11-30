# Bibliotecas locais

Distribuições fixas, carregadas localmente apenas ao clicar em **Salvar PDF automaticamente**:

- [html2canvas 1.4.1](https://github.com/niklasvh/html2canvas/releases/tag/v1.4.1): captura as páginas da prévia. Distribuição do pacote npm pelo jsDelivr; licença em `html2canvas-LICENSE.txt`.
- [jsPDF 4.2.1](https://github.com/parallax/jsPDF/releases/tag/v4.2.1): monta e baixa o arquivo PDF, incluindo os links dos QR codes. Distribuição UMD oficial; licença em `jspdf-LICENSE.txt`.

O download direto usa imagens das páginas em alta resolução. A opção de impressão do navegador mantém a exportação com texto selecionável.

O QR code é gerado localmente com [Nayuki QR Code generator 1.8.0](https://github.com/nayuki/QR-Code-generator/releases/tag/v1.8.0), distribuição oficial `qrcodegen-v1.8.0-es6.js`. O arquivo inclui a licença MIT do autor; a única adaptação é a exportação ESM ao final. O QR usa correção de erros média e uma margem branca de quatro módulos.

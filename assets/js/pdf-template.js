import { fmt, short } from './utils.js';

function sectionBar(text) { return {table:{widths:['*'],body:[[{text,fillColor:'#0b3038',color:'#ffffff',bold:true,fontSize:11,margin:[7,4,7,4],border:[false,false,false,false]}]]},layout:{hLineWidth:()=>0,vLineWidth:()=>0,paddingLeft:()=>0,paddingRight:()=>0,paddingTop:()=>0,paddingBottom:()=>0}}; }
function metricCard(name, value, dark = false, sub = '') {
  return {stack:[{text:name,fontSize:8,bold:true,alignment:'center'}, {text:value,fontSize:17,bold:true,alignment:'center',margin:[0,2,0,1]}, {text:sub||' ',fontSize:7,alignment:'center'}], fillColor:dark?'#123b43':'#eef3f1',color:dark?'#fff':'#102e35',margin:[3,5,3,5]};
}
function row(cells, widths) { return {table:{widths,body:[cells.map(x => ({...x, border:[false,false,false,false]}))]},layout:{hLineWidth:()=>0,vLineWidth:()=>0,paddingLeft:()=>2,paddingRight:()=>2,paddingTop:()=>2,paddingBottom:()=>2}}; }
function argumentBox(argumentsList, analyzed) {
  const lines = argumentsList.length ? argumentsList.map(a => ({columns:[{text:a.label.toLocaleLowerCase('pt-BR'),width:'*',fontSize:8,bold:true},{text:(a.percent||0).toLocaleString('pt-BR',{maximumFractionDigits:1})+'%',width:35,fontSize:8,bold:true,color:'#275d4f',alignment:'right'}],margin:[6,3,6,3]})) : [{text:'Argumentos não identificados no PDF de origem.',fontSize:8,italics:true,margin:[6,5,6,5]}];
  return {stack:[{text:'Principais argumentos' + (analyzed ? '  |  ' + analyzed : ''),fontSize:9,bold:true,color:'#0b3038',fillColor:'#e8efec',margin:[7,6,7,6]},...lines],margin:[0,6,0,0],border:[true,true,true,true]};
}
function detailBlock(item) {
  const context = item.context || 'Consulte a versão digital para a análise completa desta proposta.';
  return {stack:[
    sectionBar(item.title + '  |  ' + item.description),
    {text:' ',fontSize:5},
    row([metricCard('Engajamento',short(item.engagement),true,item.percent+' do total'),metricCard('Postagens',fmt(item.posts)),metricCard('Autores',fmt(item.authors)),metricCard('Alcance estimado',fmt(item.reach))],['25%','25%','25%','25%']),
    {text:'Contexto',fontSize:9,bold:true,fillColor:'#e8efec',color:'#0b3038',margin:[7,9,7,5]},
    {text:context,fontSize:9,lineHeight:1.15,alignment:'justify',margin:[7,2,7,4]},
    argumentBox(item.arguments,item.analyzed)
  ],margin:[0,0,0,14]};
}
export function createDefinition(report, qrData, url) {
  const header = () => ({table:{widths:['*',58],body:[[{stack:[{text:'CÂMARA NAS REDES',fontSize:20,bold:true,color:'#ffffff'},{text:`${report.week}ª Semana  |  ${report.period}`,fontSize:9,color:'#d9e9e4'},{text:'Resumo executivo',fontSize:9,bold:true,color:'#ffffff'}],margin:[24,8,0,7],border:[false,false,false,false],fillColor:'#0b3038'},{image:qrData,fit:[50,50],alignment:'center',margin:[0,6,8,4],link:url,border:[false,false,false,false],fillColor:'#0b3038'}]]},layout:{hLineWidth:()=>0,vLineWidth:()=>0,paddingLeft:()=>0,paddingRight:()=>0,paddingTop:()=>0,paddingBottom:()=>0},margin:[0,0,0,0]});
  const footer = (current,count) => ({columns:[{text:'Versão completa: '+url,link:url,color:'#456d64',fontSize:7,margin:[35,0,0,0]},{text:`${current} de ${count}`,alignment:'right',fontSize:8,bold:true,color:'#0b3038',margin:[0,0,35,0]}],margin:[0,8,0,0]});
  const overviewCards = report.details.map((p,i) => ({stack:[{text:`${i+1}  ${p.title}`,fontSize:8,bold:true,minHeight:32},{text:p.description,fontSize:7,minHeight:45},{text:'Engajamento',fontSize:6,color:'#506b67'},{text:fmt(p.engagement),fontSize:10,bold:true,color:'#0b3038'},{text:p.percent,fontSize:8,bold:true,color:'#326b5b'}],margin:[5,6,5,5],fillColor:'#f0f5f2'}));
  const p = report.details;
  return {pageSize:'A4',pageMargins:[34,96,34,40],defaultStyle:{font:'Roboto',color:'#17333a'},info:{title:`Câmara nas Redes — ${report.week}ª semana — resumo executivo`,subject:'Resumo do relatório enviado pelo usuário'},
    header,footer,
    content:[
      {text:'O relatório em uma página',fontSize:15,bold:true,color:'#0b3038',margin:[0,0,0,8]},
      {text:'O Câmara nas Redes apresenta os principais temas de participação pública em propostas legislativas a partir de publicações abertas em redes sociais.',fontSize:9,color:'#526963',margin:[0,0,0,14]},
      row([metricCard('Engajamento',short(report.totalEngagement),true,report.growth?report.growth+' sobre a semana anterior':''),metricCard('Postagens',fmt(report.totalPosts)),metricCard('Alcance estimado',fmt(report.totalReach))],['34%','33%','33%']),
      {text:'Evolução',fontSize:10,bold:true,fillColor:'#e8efec',margin:[0,13,0,6]},
      {text:`O engajamento da semana chegou a ${short(report.totalEngagement)}${report.growth?' — variação de '+report.growth+' em relação à semana anterior':''}.`,fontSize:10,margin:[0,0,0,14]},
      {text:'Destaques da semana',fontSize:10,bold:true,fillColor:'#e8efec',margin:[0,0,0,6]},
      row(overviewCards,['20%','20%','20%','20%','20%']),
      {text:'Panorama',fontSize:10,bold:true,fillColor:'#e8efec',margin:[0,15,0,6]},
      {text:`${p[0].title} liderou o debate, com ${p[0].percent} do engajamento. Em seguida vieram ${p[1].title} (${p[1].percent}), ${p[2].title} (${p[2].percent}), ${p[3].title} (${p[3].percent}) e ${p[4].title} (${p[4].percent}). Os detalhes das propostas e os argumentos mais recorrentes aparecem nas próximas páginas.`,fontSize:9.5,lineHeight:1.2,alignment:'justify'},
      {text:' ',pageBreak:'before'},detailBlock(p[0]),detailBlock(p[1]),
      {text:' ',pageBreak:'before'},detailBlock(p[2]),detailBlock(p[3]),
      {text:' ',pageBreak:'before'},detailBlock(p[4]),
      {text:' ',fontSize:4,margin:[0,10,0,0]},sectionBar('Metodologia'),
      {text:'Este resumo reúne dados e argumentos extraídos automaticamente do PDF de origem. As métricas, títulos e percentuais são identificados no texto selecionável do relatório. Confira a versão digital para gráficos, metodologia completa e contexto adicional.',fontSize:9,lineHeight:1.2,alignment:'justify',margin:[7,0,7,8]},
      {text:[{text:'Acessar relatório completo: ',bold:true},{text:url,link:url,color:'#326b5b',decoration:'underline'}],fontSize:9,margin:[7,4,7,0]}
    ]};
}

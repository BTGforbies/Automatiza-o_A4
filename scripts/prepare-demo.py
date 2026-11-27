"""Prepare a review fixture from the approved output PDF, without altering the reader."""
import json
import sys
from pathlib import Path
import pymupdf
import qrcode

doc = pymupdf.open(sys.argv[1])


def copy(page, y0, y1):
    blocks = doc[page].get_text('dict')['blocks']
    return '\n'.join(' '.join(span['text'] for span in line['spans']).strip()
                     for block in blocks if 'lines' in block and y0 <= block['bbox'][1] < y1
                     for line in block['lines']).strip()


demo = {
    'week': '47', 'period': '16 Nov a 22 Nov • 2026', 'edition': '1ª Edição',
    'totalEngagement': 4853973, 'totalPosts': 56555, 'totalReach': 259243153, 'growth': '73,3%',
    'evolution': copy(0, 307, 308).replace('\n', ' '), 'panorama': copy(0, 607, 608).replace('\n', ' '),
    'details': []
}
titles = ['PLP 299/2026', 'PL 5858/2026', 'Imposto sobre Lucros e Dividendos', 'Imposto sobre Grandes Fortunas', 'PL 5870/2026']
descriptions = ['Amplia instrumentos federais de gestão econômica.', 'Determina o cálculo das férias anuais em dias úteis.', 'Tributa lucros e dividendos distribuídos por empresas.', 'Institui o Imposto sobre Grandes Fortunas.', 'Regulamenta a contratação de artistas pelo poder público.']
metrics = [(2242052,24368,16513,120899039,'46,2%'), (913835,3802,3676,21651532,'18,8%'), (561263,5592,4694,50115675,'11,6%'), (317377,5224,4545,18570258,'6,5%'), (236331,1089,1000,8179509,'4,9%')]
positions = [(1,236,238),(1,591,593),(2,251,253),(2,593,595),(3,234,236)]
arguments = [
    [('Ajuste onera setor produtivo',19.7),('Juros da dívida blindados',15.2),('Ajuste necessário p/ meta fiscal',13.9)],
    [('Dias úteis ampliam descanso efetivo',46.3),('Custo elevado p/ empresas/empregadores',12.2),('Feriados/fins de semana já são direito',11)],
    [('Bitributação sobre lucros distribuídos',18.5),('Impacto em pequenos empresários e MEI',17.5),('Alíquota progressiva até 25% dividendos',15.1)],
    [('IGF reduz desigualdade social',27.6),('Congresso bloqueia o IGF',15.8),('IGF financia políticas sociais',14.5)],
    [('Apoio direto à proposta',40.9),('Prioridade do básico sobre shows',20.9),('Shows públicos como desvio/corrupção',10.3)]
]
analyzed = ['244 Postagens Analisadas','82 Postagens Analisadas','243 Posts e 49 Comentários Analisados','152 Postagens Analisadas','25 Posts e 921 Comentários Analisados']
for i, title in enumerate(titles):
    page, y0, y1 = positions[i]
    # Context positions vary slightly between exports; select the long prose block.
    candidates = [b for b in doc[page].get_text('blocks') if y0 - 10 <= b[1] < y1 + 10 and len(b[4]) > 100]
    context = candidates[0][4].replace('\n',' ').strip() if candidates else ''
    engagement, posts, authors, reach, percent = metrics[i]
    demo['details'].append(dict(title=title, description=descriptions[i], context=context, engagement=engagement, posts=posts, authors=authors, reach=reach, percent=percent, analyzed=analyzed[i], arguments=[dict(label=l,percent=p) for l,p in arguments[i]], related='PL 5854/2026  |  PL 5889/2026' if i==2 else 'PL 5852/2026  |  PLP 307/2026  |  PLP 297/2026' if i==3 else ''))
destination = Path('assets/data')
destination.mkdir(exist_ok=True)
(destination/'example-report.json').write_text(json.dumps(demo,ensure_ascii=False,indent=2),encoding='utf-8')
# Re-encode the original link with a clean quiet zone; a PDF crop includes frame pixels.
qrcode.make('https://cd.leg.br/CDRedes1_Semana47', box_size=8, border=4).save(destination/'example-qr.png')
print([(item['title'],len(item['context'])) for item in demo['details']])

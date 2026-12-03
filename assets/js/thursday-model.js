const text = value => String(value ?? '').trim();
const count = value => Number.isFinite(Number(value)) ? Math.max(0, Number(value)) : 0;

export function normalizeThursdayReport(input = {}) {
  return {
    kind: 'thursday', week: text(input.week), edition: '2ª Edição', period: text(input.period),
    overview: text(input.overview),
    details: (input.details || []).map(item => ({
      title: text(item.title), description: text(item.description), related: text(item.related), posts: count(item.posts),
      engagement: count(item.engagement), percent: text(item.percent),
      channel: text(item.channel), mobilized: text(item.mobilized), opinion: text(item.opinion)
    }))
  };
}

export function missingThursdayFields(report) {
  const missing = [];
  if (!report.week) missing.push('Semana');
  if (!report.period) missing.push('Período');
  if (!report.overview) missing.push('Parcial da semana');
  if (report.details?.length !== 5) missing.push('Cinco propostas');
  for (const [index, item] of (report.details || []).entries()) {
    for (const key of ['title', 'description', 'percent', 'channel', 'mobilized', 'opinion']) {
      if (!item[key]) missing.push(`Proposta ${index + 1}: ${key}`);
    }
  }
  return missing;
}

const classes: Record<string, string> = {
  c: '[cčć]', č: '[cčć]', ć: '[cčć]',
  s: '[sš]', š: '[sš]', z: '[zž]', ž: '[zž]',
};

export function normalizeSearchText(value: string) {
  return value.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'dj');
}

export function buildAccentInsensitivePattern(value: string) {
  const text = value.trim().toLowerCase();
  let pattern = '';
  for (let i = 0; i < text.length; i++) {
    if (text[i] === 'd' && text[i + 1] === 'j') {
      pattern += '(?:dj|đ)';
      i++;
    } else if (text[i] === 'đ') {
      pattern += '(?:đ|dj)';
    } else {
      pattern += classes[text[i]] ?? text[i].replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    }
  }
  return pattern;
}

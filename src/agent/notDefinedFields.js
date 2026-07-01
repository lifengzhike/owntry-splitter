import fs from 'node:fs/promises';
import path from 'node:path';

export async function appendNotDefinedFields(report, options = {}) {
  const fields = uniqueUnrecognizedFields(report?.unrecognizedFields ?? []);
  if (fields.length === 0) {
    return { appendedCount: 0 };
  }

  const filePath = options.filePath ?? path.join(process.cwd(), 'notdefine.md');
  const now = options.now ?? new Date();
  const section = formatSection(report, fields, now);
  await fs.appendFile(filePath, section, 'utf8');

  return {
    appendedCount: fields.length,
    filePath
  };
}

function uniqueUnrecognizedFields(fields) {
  const seen = new Set();
  const unique = [];
  for (const field of fields) {
    const label = String(field?.label ?? '').trim();
    if (!label || seen.has(label)) continue;
    seen.add(label);
    unique.push({
      label,
      type: field.type || '',
      required: field.required === true
    });
  }
  return unique;
}

function formatSection(report, fields, now) {
  const lines = [
    '',
    `## ${now.toISOString()}`,
    '',
    `- URL: ${report?.url || ''}`,
    `- 平台: ${report?.platformName || report?.platform || ''}`,
    '- 未定义字段:'
  ];

  for (const field of fields) {
    const requiredText = field.required ? '必填' : '非必填';
    const typeText = field.type ? `, ${field.type}` : '';
    lines.push(`  - ${field.label} (${requiredText}${typeText})`);
  }

  lines.push('');
  return `${lines.join('\n')}`;
}

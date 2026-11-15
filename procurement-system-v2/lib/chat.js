'use strict';
// Parse a WhatsApp group export (محادثة_القروب.txt).
// Line format: [DD/MM/YYYY, HH:MM:SS] sender: text  (Riyadh local time).
// A line without that header continues the previous message.

const fs = require('fs');

const HEADER = /^\[(\d{2})\/(\d{2})\/(\d{4}), (\d{2}):(\d{2}):(\d{2})\] ([^:]+): ?(.*)$/;

function parseChat(file) {
  const messages = [];
  for (const rawLine of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const line = rawLine.replace(/[‎‏]/g, '');
    const m = HEADER.exec(line);
    if (m) {
      const [, dd, mm, yyyy, hh, mi, ss, sender, text] = m;
      messages.push({ date: `${yyyy}-${mm}-${dd}`, time: `${hh}:${mi}:${ss}`, sender: sender.trim(), text });
    } else if (messages.length && line.trim()) {
      messages[messages.length - 1].text += `\n${line}`;
    }
  }
  return messages;
}

const requestNumbers = (text) => text.match(/PR-\d{4}-\d{4}/g) || [];
const isUnsaved = (sender) => /^\+\d/.test(sender);

module.exports = { parseChat, requestNumbers, isUnsaved };

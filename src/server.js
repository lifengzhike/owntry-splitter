import http from 'node:http';

import { appendNotDefinedFields } from './agent/notDefinedFields.js';
import { createTaskReport } from './agent/task.js';
import { runBrowserTask } from './agent/formFiller.js';
import { getServerConfig } from './serverConfig.js';
import { assertAuthorized, sanitizeTaskForCloud } from './serverSecurity.js';

const config = getServerConfig();
const { host, port } = config;

const server = http.createServer(async (request, response) => {
  try {
    setCorsHeaders(response);
    if (request.method === 'OPTIONS') {
      response.writeHead(204);
      response.end();
      return;
    }

    if (request.method === 'GET' && request.url === '/api/health') {
      sendJson(response, 200, { ok: true, service: 'xiaohongshu-form-agent' });
      return;
    }

    if (request.method === 'POST' && request.url === '/api/tasks/dry-run') {
      assertAuthorized(request, config);
      const task = sanitizeTaskForCloud(await readJson(request), config);
      const report = createTaskReport(task);
      await appendNotDefinedFieldsSafely(report);
      sendJson(response, 200, report);
      return;
    }

    if (request.method === 'POST' && request.url === '/api/tasks/run') {
      assertAuthorized(request, config);
      const task = sanitizeTaskForCloud(await readJson(request), config);
      const result = await runBrowserTask(task);
      await appendNotDefinedFieldsSafely(result);
      sendJson(response, result.pageStatus === 'error' ? 500 : 200, result);
      return;
    }

    sendJson(response, 404, { error: 'Not found' });
  } catch (error) {
    sendJson(response, error.statusCode || 500, {
      error: error instanceof Error ? error.message : String(error)
    });
  }
});

server.listen(port, host, () => {
  console.log(`Local form agent listening on http://${host}:${port}`);
});

function setCorsHeaders(response) {
  response.setHeader('Access-Control-Allow-Origin', '*');
  response.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
  response.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
}

function sendJson(response, statusCode, payload) {
  response.writeHead(statusCode, { 'Content-Type': 'application/json; charset=utf-8' });
  response.end(JSON.stringify(payload, null, 2));
}

function readJson(request) {
  return new Promise((resolve, reject) => {
    let body = '';
    request.setEncoding('utf8');
    request.on('data', (chunk) => {
      body += chunk;
      if (body.length > 1_000_000) {
        reject(new Error('请求体过大'));
      }
    });
    request.on('end', () => {
      try {
        resolve(body ? JSON.parse(body) : {});
      } catch {
        reject(new Error('请求体不是合法 JSON'));
      }
    });
    request.on('error', reject);
  });
}

async function appendNotDefinedFieldsSafely(report) {
  try {
    const result = await appendNotDefinedFields(report);
    if (result.appendedCount > 0) {
      report.notDefinedFieldsLogged = result;
    }
  } catch (error) {
    report.notDefinedFieldsLogError = error instanceof Error ? error.message : String(error);
  }
}

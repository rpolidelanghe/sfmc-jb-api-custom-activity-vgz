'use strict';

require('dotenv').config();

const express = require('express');
const helmet = require('helmet');
const morgan = require('morgan');
const path = require('path');

const app = express();
const PORT = Number(process.env.PORT || 3000);
const PUBLIC_DIR = path.join(__dirname, 'public');
const ENTRY_FIELD = process.env.DEFAULT_JOURNEY_DATA_FIELD || 'KlantNR';
const DEFAULT_RELATIENUMMER_BINDING = process.env.DEFAULT_RELATIENUMMER_BINDING || `{{Event.APIEvent-xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx.${ENTRY_FIELD}}}`;

const BRANCH = Object.freeze({
  SUCCESS: 'success',
  MISSING_DATA: 'missingData',
  API_ERROR: 'apiError'
});

app.set('trust proxy', true);
app.use(helmet({
  contentSecurityPolicy: false,
  xFrameOptions: false,
  crossOriginEmbedderPolicy: false,
  crossOriginOpenerPolicy: false,
  crossOriginResourcePolicy: false
}));
app.use(morgan(process.env.LOG_FORMAT || 'combined'));
app.use(express.json({ limit: '1mb', type: ['application/json', 'text/plain'] }));
app.use(express.urlencoded({ extended: true }));

function bool(value, fallback) {
  if (value === undefined || value === null || value === '') return fallback;
  return String(value).toLowerCase() === 'true';
}

function baseUrl(req) {
  if (process.env.PUBLIC_BASE_URL) return process.env.PUBLIC_BASE_URL.replace(/\/$/, '');
  const proto = (req.get('x-forwarded-proto') || req.protocol).split(',')[0];
  return `${proto}://${req.get('host')}`.replace(/^http:/, 'https:');
}

function csv(name, fallback) {
  return String(process.env[name] || fallback).split(',').map((v) => v.trim()).filter(Boolean);
}

function str(value) {
  if (value === undefined || value === null) return '';
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  return JSON.stringify(value);
}

function placeholder(value) {
  const text = str(value).trim();
  return text === '{{Contact.Key}}' || text.includes('xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx');
}

function unresolved(value) {
  return /^\{\{.+\}\}$/.test(str(value).trim());
}

function missingAtRuntime(value) {
  const text = str(value).trim();
  return !text || placeholder(text) || unresolved(text);
}

function outArguments() {
  return [
    { branchResult: '' },
    { status: '' },
    { apiStatusCode: 0 },
    { message: '' },
    { correlationId: '' },
    { missingFields: '' },
    { errorCode: '' },
    { isError: '' }
  ];
}

function outcomes() {
  return [
    { arguments: { branchResult: BRANCH.SUCCESS }, metaData: { label: 'Success' } },
    { arguments: { branchResult: BRANCH.MISSING_DATA }, metaData: { label: 'Missing required data' } },
    { arguments: { branchResult: BRANCH.API_ERROR }, metaData: { label: 'API error' } }
  ];
}

function result({ branchResult, status, apiStatusCode = 0, message = '', correlationId = '', missingFields = '', errorCode = '' }) {
  return {
    branchResult: str(branchResult),
    status: str(status),
    apiStatusCode: Number(apiStatusCode || 0),
    message: str(message),
    correlationId: str(correlationId),
    missingFields: Array.isArray(missingFields) ? missingFields.join(',') : str(missingFields),
    errorCode: str(errorCode),
    isError: branchResult === BRANCH.SUCCESS ? 'false' : 'true'
  };
}

function buildConfig(root) {
  const key = process.env.APPLICATION_EXTENSION_KEY || 'REPLACE_WITH_JB_COMPONENT_KEY';
  const useJwt = bool(process.env.USE_JWT, false);
  return {
    workflowApiVersion: '1.1',
    key,
    metaData: {
      icon: 'images/icon.svg',
      category: process.env.ACTIVITY_CATEGORY || 'flow',
      expressionBuilderPrefix: 'VGZ API Activity',
      isConfigured: false,
      configOnDrop: true
    },
    type: 'RestDecision',
    lang: {
      'en-US': {
        name: process.env.ACTIVITY_NAME || 'Send Data to API',
        description: 'Sends RelatieNummer, Brand and TemplateId to an API endpoint and routes by result.'
      }
    },
    arguments: {
      execute: {
        inArguments: [
          { RelatieNummer: DEFAULT_RELATIENUMMER_BINDING },
          { Brand: process.env.DEFAULT_BRAND || 'VGZ' },
          { TemplateId: '' }
        ],
        outArguments: outArguments(),
        url: `${root}/execute`,
        useJwt,
        timeout: Number(process.env.EXECUTE_TIMEOUT_MS || 20000),
        retryCount: Number(process.env.EXECUTE_RETRY_COUNT || 0),
        retryDelay: Number(process.env.EXECUTE_RETRY_DELAY_MS || 1000),
        concurrentRequests: Number(process.env.EXECUTE_CONCURRENT_REQUESTS || 5)
      }
    },
    configurationArguments: {
      applicationExtensionKey: key,
      save: { url: `${root}/save`, useJwt },
      validate: { url: `${root}/validate`, useJwt },
      publish: { url: `${root}/publish`, useJwt },
      unpublish: { url: `${root}/unpublish`, useJwt },
      stop: { url: `${root}/stop`, useJwt }
    },
    userInterfaces: {
      configModal: { url: `${root}/index.html`, height: 720, width: 860, fullscreen: false }
    },
    wizardSteps: [{ label: 'Configure API request', key: 'step1', active: true }],
    outcomes: outcomes(),
    schema: {
      arguments: {
        execute: {
          inArguments: [
            { RelatieNummer: { dataType: 'Text', isNullable: false, direction: 'in', access: 'visible' } },
            { Brand: { dataType: 'Text', isNullable: false, direction: 'in', access: 'visible' } },
            { TemplateId: { dataType: 'Text', isNullable: false, direction: 'in', access: 'visible' } }
          ],
          outArguments: [
            { branchResult: { dataType: 'Text', isNullable: false, direction: 'out', access: 'visible' } },
            { status: { dataType: 'Text', isNullable: false, direction: 'out', access: 'visible' } },
            { apiStatusCode: { dataType: 'Number', isNullable: false, direction: 'out', access: 'visible' } },
            { message: { dataType: 'Text', isNullable: false, direction: 'out', access: 'visible' } },
            { correlationId: { dataType: 'Text', isNullable: false, direction: 'out', access: 'visible' } },
            { missingFields: { dataType: 'Text', isNullable: false, direction: 'out', access: 'visible' } },
            { errorCode: { dataType: 'Text', isNullable: false, direction: 'out', access: 'visible' } },
            { isError: { dataType: 'Text', isNullable: false, direction: 'out', access: 'visible' } }
          ]
        }
      }
    },
    copySettings: { allowCopy: true, ignoreArguments: [] }
  };
}

function flattenInArguments(source) {
  let args = [];
  if (Array.isArray(source && source.inArguments)) args = source.inArguments;
  else if (Array.isArray(source && source.arguments && source.arguments.execute && source.arguments.execute.inArguments)) args = source.arguments.execute.inArguments;
  else if (Array.isArray(source)) args = source;
  return args.reduce((out, item) => {
    if (item && typeof item === 'object' && !Array.isArray(item)) {
      Object.keys(item).forEach((key) => { out[key] = item[key]; });
    }
    return out;
  }, {});
}

function outbound(inArgs) {
  return csv('FORWARDED_FIELDS', 'RelatieNummer,Brand,TemplateId').reduce((payload, field) => {
    payload[field] = str(inArgs[field]).trim();
    return payload;
  }, {});
}

function missingFields(payload) {
  return csv('REQUIRED_FIELDS', 'RelatieNummer,Brand,TemplateId').filter((field) => missingAtRuntime(payload[field]));
}

function responseMessage(text, parsed) {
  if (parsed) return str(parsed.message || parsed.Message || parsed.statusMessage || parsed.status || 'OK');
  return text ? text.slice(0, 500) : 'OK';
}

function correlationId(parsed) {
  if (!parsed) return '';
  return str(parsed.correlationId || parsed.CorrelationId || parsed.requestId || parsed.id || '');
}

function applicationError(parsed) {
  if (!parsed || typeof parsed !== 'object') return false;
  const status = str(parsed.status || parsed.Status || parsed.result || parsed.Result).toUpperCase();
  const branch = str(parsed.branchResult || parsed.BranchResult).toLowerCase();
  if (parsed.success === false || parsed.Success === false) return true;
  if (['ERROR', 'FAILED', 'FAIL', 'FAILURE', 'API_ERROR'].includes(status)) return true;
  if (['apierror', 'api_error', 'error', 'failed', 'fail'].includes(branch)) return true;
  return false;
}

function headers() {
  const h = { 'Content-Type': 'application/json', Accept: 'application/json' };
  if (process.env.TARGET_API_AUTH_HEADER_NAME && process.env.TARGET_API_AUTH_HEADER_VALUE) {
    h[process.env.TARGET_API_AUTH_HEADER_NAME] = process.env.TARGET_API_AUTH_HEADER_VALUE;
  }
  return h;
}

app.get('/health', (req, res) => res.status(200).json({ ok: true }));
app.get('/config.json', (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.status(200).json(buildConfig(baseUrl(req)));
});
app.use(express.static(PUBLIC_DIR));
app.get('/', (req, res) => res.sendFile(path.join(PUBLIC_DIR, 'index.html')));

function ok(req, res) { res.status(200).json({ success: true }); }
app.post('/save', ok);
app.post('/publish', ok);
app.post('/unpublish', ok);
app.post('/stop', ok);

app.post('/validate', (req, res) => {
  const payload = outbound(flattenInArguments(req.body));
  const errors = [];
  if (!payload.Brand) errors.push('Brand is required.');
  if (!payload.TemplateId) errors.push('TemplateId is required.');
  if (!payload.RelatieNummer) errors.push(`RelatieNummer data binding is required. Use the journey entry source field ${ENTRY_FIELD}.`);
  if (placeholder(payload.RelatieNummer)) errors.push(`RelatieNummer still contains a placeholder binding. Configure the Journey Entry Source first, then reopen this activity or paste the exact ${ENTRY_FIELD} Event binding.`);
  res.status(200).json(errors.length ? { success: false, errors } : { success: true });
});

app.post('/execute', async (req, res) => {
  const payload = outbound(flattenInArguments(req.body));
  const missing = missingFields(payload);

  if (missing.length) {
    return res.status(200).json(result({
      branchResult: BRANCH.MISSING_DATA,
      status: 'MISSING_DATA',
      message: `Missing required field(s): ${missing.join(', ')}`,
      missingFields: missing,
      errorCode: 'MISSING_REQUIRED_DATA'
    }));
  }

  if (!process.env.TARGET_API_URL) {
    return res.status(200).json(result({
      branchResult: BRANCH.SUCCESS,
      status: 'MOCK_OK',
      message: 'No TARGET_API_URL configured. The activity is running in local echo mode.'
    }));
  }

  const timeoutMs = Number(process.env.TARGET_API_TIMEOUT_MS || 15000);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const apiResponse = await fetch(process.env.TARGET_API_URL, {
      method: 'POST',
      headers: headers(),
      body: JSON.stringify(payload),
      signal: controller.signal
    });

    const text = await apiResponse.text();
    let parsed = null;
    try { parsed = text ? JSON.parse(text) : null; } catch (e) { parsed = null; }

    const invalidJson = !parsed || typeof parsed !== 'object';
    const success = apiResponse.ok && !invalidJson && !applicationError(parsed);

    return res.status(200).json(result({
      branchResult: success ? BRANCH.SUCCESS : BRANCH.API_ERROR,
      status: success ? 'OK' : 'API_ERROR',
      apiStatusCode: apiResponse.status,
      message: invalidJson
        ? `Target API did not return valid JSON. Response preview: ${text ? text.slice(0, 250) : ''}`
        : responseMessage(text, parsed),
      correlationId: correlationId(parsed),
      errorCode: success ? '' : invalidJson ? 'TARGET_API_INVALID_JSON' : 'TARGET_API_ERROR'
    }));
  } catch (error) {
    return res.status(200).json(result({
      branchResult: BRANCH.API_ERROR,
      status: 'ERROR',
      message: error.name === 'AbortError' ? `Target API timed out after ${timeoutMs}ms.` : error.message,
      errorCode: error.name === 'AbortError' ? 'TARGET_API_TIMEOUT' : 'TARGET_API_EXCEPTION'
    }));
  } finally {
    clearTimeout(timer);
  }
});

app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);
  res.status(500).json({ success: false, message: err.message });
});

app.listen(PORT, () => {
  console.log(`Custom activity server listening on port ${PORT}`);
});

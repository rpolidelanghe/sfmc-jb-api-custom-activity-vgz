(function () {
  'use strict';

  var FIELD = 'KlantNR';
  var DEFAULT_BINDING = '{{Event.APIEvent-xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx.KlantNR}}';
  var CONTACT_KEY_BINDING = '{{Contact.Key}}';
  var BRANCH = { SUCCESS: 'success', MISSING_DATA: 'missingData', API_ERROR: 'apiError' };

  var payload = {};
  var detectedEventKey = '';
  var detectedBinding = '';
  var connection = new Postmonger.Session();

  var elements = {
    brand: document.getElementById('brand'),
    templateId: document.getElementById('templateId'),
    relatieNummer: document.getElementById('relatieNummer'),
    eventDefinitionKey: document.getElementById('eventDefinitionKey'),
    bindingStatus: document.getElementById('bindingStatus'),
    error: document.getElementById('error')
  };

  function showError(message) {
    elements.error.textContent = message;
    elements.error.classList.add('is-visible');
  }

  function clearError() {
    elements.error.textContent = '';
    elements.error.classList.remove('is-visible');
  }

  function setBindingStatus(message, isWarning) {
    if (!elements.bindingStatus) return;
    elements.bindingStatus.textContent = message;
    elements.bindingStatus.classList.toggle('is-warning', Boolean(isWarning));
    elements.bindingStatus.classList.add('is-visible');
  }

  function executeArgs() {
    payload.arguments = payload.arguments || {};
    payload.arguments.execute = payload.arguments.execute || {};
    payload.arguments.execute.inArguments = payload.arguments.execute.inArguments || [];
    payload.arguments.execute.outArguments = payload.arguments.execute.outArguments || [];
    return payload.arguments.execute;
  }

  function getInArgument(name) {
    var args = executeArgs().inArguments;
    for (var i = 0; i < args.length; i += 1) {
      if (Object.prototype.hasOwnProperty.call(args[i], name)) return args[i][name];
    }
    return '';
  }

  function setInArgument(name, value) {
    var args = executeArgs().inArguments;
    var nextArgs = [];
    for (var i = 0; i < args.length; i += 1) {
      if (!Object.prototype.hasOwnProperty.call(args[i], name)) nextArgs.push(args[i]);
    }
    var item = {};
    item[name] = value;
    nextArgs.push(item);
    executeArgs().inArguments = nextArgs;
  }

  function setOutArguments() {
    executeArgs().outArguments = [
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

  function setOutcomes() {
    payload.outcomes = [
      { arguments: { branchResult: BRANCH.SUCCESS }, metaData: { label: 'Success' } },
      { arguments: { branchResult: BRANCH.MISSING_DATA }, metaData: { label: 'Missing required data' } },
      { arguments: { branchResult: BRANCH.API_ERROR }, metaData: { label: 'API error' } }
    ];
  }

  function readForm() {
    return {
      brand: elements.brand.value.trim(),
      templateId: elements.templateId.value.trim(),
      relatieNummer: elements.relatieNummer.value.trim()
    };
  }

  function validate(values) {
    if (!values.brand) return 'Select a brand.';
    if (!values.templateId) return 'TemplateId is required.';
    if (!values.relatieNummer) return 'RelatieNummer data binding is required. Use the KlantNR field from the Journey Entry Source.';
    if (values.relatieNummer === CONTACT_KEY_BINDING) return 'RelatieNummer must come from Journey Data field KlantNR, not Contact.Key.';
    if (values.relatieNummer.indexOf('xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx') !== -1) return 'RelatieNummer still contains the placeholder APIEvent key. Configure the Entry Source first, then reopen this activity, or paste the exact Event binding manually.';
    if (values.relatieNummer.indexOf('.' + FIELD) === -1 && values.relatieNummer.indexOf('"' + FIELD + '"') === -1) return 'RelatieNummer should bind to the Journey Entry Source field KlantNR.';
    return '';
  }

  function stripMustache(value) {
    return String(value || '').trim().replace(/^\{\{\s*/, '').replace(/\s*\}\}$/, '').replace(/\.$/, '');
  }

  function bindingFromKeyOrPrefix(value) {
    var path = stripMustache(value);
    if (!path) return '';
    if (path.indexOf('Event.') !== 0) path = 'Event.' + path;
    if (path.slice(-1 * (FIELD.length + 1)) !== '.' + FIELD) path += '.' + FIELD;
    return '{{' + path + '}}';
  }

  function findEventKey(model, depth) {
    var key;
    var value;
    if (!model || typeof model !== 'object' || depth > 6) return '';

    value = model.keyPrefix || model.eventDefinitionKey || model.EventDefinitionKey || model.definitionKey || model.DefinitionKey || model.customerKey || model.CustomerKey || model.key;
    if (value) return String(value);

    for (key in model) {
      if (Object.prototype.hasOwnProperty.call(model, key) && typeof model[key] === 'string') {
        if (model[key].indexOf('APIEvent-') === 0 || model[key].indexOf('DEAudience-') === 0 || model[key].indexOf('Event.') === 0) return model[key];
      }
    }
    for (key in model) {
      if (Object.prototype.hasOwnProperty.call(model, key)) {
        value = findEventKey(model[key], depth + 1);
        if (value) return value;
      }
    }
    return '';
  }

  function shouldAutoReplace(value) {
    var text = String(value || '').trim();
    return !text || text === DEFAULT_BINDING || text === CONTACT_KEY_BINDING || text.indexOf('xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx') !== -1;
  }

  function applyDetectedBinding() {
    if (!detectedBinding) return;
    if (elements.eventDefinitionKey) elements.eventDefinitionKey.value = stripMustache(detectedEventKey).replace(/^Event\./, '');
    if (shouldAutoReplace(elements.relatieNummer.value)) {
      elements.relatieNummer.value = detectedBinding;
      setBindingStatus('RelatieNummer was auto-bound to Journey Data field KlantNR from the Entry Source.', false);
    } else {
      setBindingStatus('Entry Event key detected. Existing RelatieNummer binding was kept because it was manually configured.', false);
    }
  }

  function populateForm() {
    elements.brand.value = getInArgument('Brand') || elements.brand.options[0].value;
    elements.templateId.value = getInArgument('TemplateId') || '';
    elements.relatieNummer.value = getInArgument('RelatieNummer') || DEFAULT_BINDING;
    applyDetectedBinding();
  }

  function updateButtonState() {
    connection.trigger('updateButton', { button: 'next', text: 'done', visible: true, enabled: true });
    connection.trigger('updateButton', { button: 'back', visible: false });
  }

  function requestTriggerEventDefinition() {
    connection.trigger('requestTriggerEventDefinition');
  }

  function initialize(data) {
    payload = data || {};
    populateForm();
    setOutcomes();
    updateButtonState();
    requestTriggerEventDefinition();
  }

  function save() {
    clearError();
    var values = readForm();
    var error = validate(values);
    if (error) {
      showError(error);
      connection.trigger('ready');
      updateButtonState();
      requestTriggerEventDefinition();
      return;
    }

    payload.type = 'RestDecision';
    setInArgument('RelatieNummer', values.relatieNummer);
    setInArgument('Brand', values.brand);
    setInArgument('TemplateId', values.templateId);
    setOutArguments();
    setOutcomes();
    payload.metaData = payload.metaData || {};
    payload.metaData.isConfigured = true;
    connection.trigger('updateActivity', payload);
  }

  function handleTriggerEventDefinition(eventDefinitionModel) {
    detectedEventKey = findEventKey(eventDefinitionModel, 0);
    detectedBinding = bindingFromKeyOrPrefix(detectedEventKey);
    if (!detectedBinding) {
      setBindingStatus('Could not auto-detect the Journey Entry Event key. Paste the Event binding manually, using the KlantNR field.', true);
      return;
    }
    applyDetectedBinding();
  }

  function onReady() {
    connection.trigger('ready');
    requestTriggerEventDefinition();
  }

  connection.on('initActivity', initialize);
  connection.on('requestedTriggerEventDefinition', handleTriggerEventDefinition);
  connection.on('clickedNext', save);
  connection.on('gotoStep', updateButtonState);

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', onReady);
  else onReady();
}());
